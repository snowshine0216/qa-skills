#!/usr/bin/env python3
"""Delta-only NFS migration helpers; deliberately never copy a whole config."""
import json, sys
from copy import deepcopy
import xml.etree.ElementTree as ET
from pathlib import Path

RUNTIME_KEYS = {"identityToken.secretKey"}


def logical_blocks(text):
    """Return physical blocks using Java-properties continuation rules."""
    blocks, current = [], []
    for line in text.splitlines(keepends=True):
        current.append(line)
        body = line.rstrip("\r\n")
        trailing = len(body) - len(body.rstrip("\\"))
        if trailing % 2:
            continue
        blocks.append("".join(current))
        current = []
    if current:
        blocks.append("".join(current))
    return blocks


def logical_text(block):
    lines = block.splitlines()
    if not lines:
        return ""
    result = lines[0]
    for line in lines[1:]:
        result = result[:-1] + line.lstrip(" \t\f")
    return result


def decode_property_key(raw):
    decoded, index = [], 0
    escapes = {"t": "\t", "n": "\n", "r": "\r", "f": "\f"}
    while index < len(raw):
        if raw[index] != "\\" or index + 1 == len(raw):
            decoded.append(raw[index]); index += 1
            continue
        escaped = raw[index + 1]
        if escaped == "u" and index + 5 < len(raw):
            try:
                decoded.append(chr(int(raw[index + 2:index + 6], 16)))
                index += 6
                continue
            except ValueError:
                pass
        decoded.append(escapes.get(escaped, escaped))
        index += 2
    return "".join(decoded)


def property_item(block):
    text = logical_text(block)
    start = len(text) - len(text.lstrip(" \t\f"))
    if start == len(text) or text[start] in "#!":
        return None
    escaped, delimiter = False, len(text)
    for index in range(start, len(text)):
        char = text[index]
        if escaped:
            escaped = False
        elif char == "\\":
            escaped = True
        elif char in "=: \t\f":
            delimiter = index
            break
    return decode_property_key(text[start:delimiter]), block


def source_properties(path):
    items = {}
    for block in logical_blocks(Path(path).read_text(encoding="utf-8")):
        item = property_item(block)
        if item:
            items[item[0]] = item[1]
    return items


def merge_properties(source_path, target_path, output_path):
    source = source_properties(source_path)
    target_lines = logical_blocks(Path(target_path).read_text(encoding="utf-8"))
    target_keys = set()
    merged = []
    for line in target_lines:
        item = property_item(line)
        if not item or item[0] in RUNTIME_KEYS or item[0] not in source:
            merged.append(line)
            continue
        target_keys.add(item[0])
        merged.append(source[item[0]])
    for key, block in source.items():
        if key not in RUNTIME_KEYS and key not in target_keys:
            if merged and not merged[-1].endswith(("\n", "\r")):
                merged.append("\n")
            merged.append(block)
    Path(output_path).write_text("".join(merged), encoding="utf-8")


def find_index(directory, required=True):
    indexes = []
    for path in sorted(Path(directory).glob("*.xml")):
        if path.name.startswith("mobileConfig-"):
            continue
        try:
            if any(element.tag.rsplit("}", 1)[-1] == "cnfs" for element in ET.parse(path).iter()):
                indexes.append(path)
        except ET.ParseError:
            continue
    if len(indexes) > 1 or (required and not indexes):
        raise ValueError(f"expected exactly one Mobile XML index with <cnfs> in {directory}; found {len(indexes)}")
    return indexes[0] if indexes else None


def cnf_by_cid(path):
    tree = ET.parse(path)
    root = tree.getroot()
    result = {}
    parent = None
    for element in root.iter():
        if element.tag.rsplit("}", 1)[-1] == "cnfs":
            parent = element
        if element.tag.rsplit("}", 1)[-1] == "cnf" and "cid" in element.attrib:
            result[element.attrib["cid"]] = ET.tostring(element, encoding="unicode")
    if parent is None:
        raise ValueError(f"Mobile index has no <cnfs> parent: {path}")
    return tree, parent, result


def merge_mobile(source_dir, target_dir, plan_path):
    source_dir, target_dir = Path(source_dir), Path(target_dir)
    config_paths = sorted(source_dir.glob("mobileConfig-*.xml"))
    source_index = find_index(source_dir, bool(config_paths))
    if source_index is None:
        Path(plan_path).write_text('{"files": [], "index": null}', encoding="utf-8")
        return
    target_index = find_index(target_dir, False) or target_dir / source_index.name
    source_tree, _, source_entries = cnf_by_cid(source_index)
    target_exists = target_index.exists()
    if target_exists:
        target_tree, target_parent, target_entries = cnf_by_cid(target_index)
    else:
        target_tree, target_parent, target_entries = None, None, {}
    files = []
    for source in config_paths:
        target = target_dir / source.name
        if not target.exists():
            files.append(source.name)
        elif target.read_bytes() != source.read_bytes():
            raise ValueError(f"Mobile config collision for {source.name}; refusing overwrite")
    additions = []
    for cid, source_xml in source_entries.items():
        target_xml = target_entries.get(cid)
        if target_xml is None:
            additions.append(cid)
        elif target_xml != source_xml:
            raise ValueError(f"Mobile index collision for cid={cid}; refusing overwrite")
    index_changed = bool(additions) or not target_exists
    if not target_exists:
        target_index.write_bytes(source_index.read_bytes())
    elif additions:
        source_parent = next(element for element in source_tree.getroot().iter()
                             if element.tag.rsplit("}", 1)[-1] == "cnfs")
        for element in source_parent:
            if element.tag.rsplit("}", 1)[-1] == "cnf" and element.attrib.get("cid") in additions:
                target_parent.append(deepcopy(element))
        ET.indent(target_tree, space="  ")
        target_tree.write(target_index, encoding="unicode", xml_declaration=False)
    for filename in files:
        (target_dir / filename).write_bytes((source_dir / filename).read_bytes())
    Path(plan_path).write_text(json.dumps({"files": files, "index": target_index.name if index_changed else None}), encoding="utf-8")


def main(argv):
    try:
        command, *args = argv
        if command == "properties" and len(args) == 3:
            merge_properties(*args)
        elif command == "mobile" and len(args) == 3:
            merge_mobile(*args)
        else:
            raise ValueError("usage: nfs-config-delta.py {properties|mobile} source target output")
    except (ValueError, ET.ParseError) as error:
        print(error, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
