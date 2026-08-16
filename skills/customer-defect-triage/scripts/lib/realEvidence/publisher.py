import json
import os
import stat
import sys


DIR_FLAGS = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW


def reject(code="REAL_E2_UNSAFE_PUBLICATION"):
    raise RuntimeError(code)


def valid_name(name):
    if not name or name in (".", "..") or "/" in name:
        reject("REAL_E2_CANONICAL_PATH_REQUIRED")


def descriptor_identity(fd):
    info = os.fstat(fd)
    if not stat.S_ISDIR(info.st_mode):
        reject("REAL_E2_UNSAFE_DIRECTORY")
    return info.st_dev, info.st_ino


def directory_identity(fd, mode=None):
    info = os.fstat(fd)
    descriptor_identity(fd)
    if info.st_uid != os.getuid() or info.st_mode & 0o022:
        reject("REAL_E2_UNSAFE_DIRECTORY")
    if mode is not None and stat.S_IMODE(info.st_mode) != mode:
        reject("REAL_E2_UNSAFE_DIRECTORY")
    return info.st_dev, info.st_ino


def open_child(parent, name, create):
    valid_name(name)
    try:
        return os.open(name, DIR_FLAGS, dir_fd=parent)
    except FileNotFoundError:
        if not create:
            raise
        os.mkdir(name, 0o700, dir_fd=parent)
        return os.open(name, DIR_FLAGS, dir_fd=parent)
    except OSError:
        reject("REAL_E2_UNSAFE_DIRECTORY")


def open_path(root, parts, create=False, safe=True):
    descriptors = [root]
    for name in parts:
        child = open_child(descriptors[-1], name, create)
        (directory_identity if safe else descriptor_identity)(child)
        descriptors.append(child)
    return descriptors


def same_leaf(directory, name, identity):
    current = os.stat(name, dir_fd=directory, follow_symlinks=False)
    return stat.S_ISREG(current.st_mode) and current.st_nlink == 1 and (current.st_dev, current.st_ino) == identity


def remove_owned(directory, item):
    descriptor, name, identity = item
    try:
        info = os.fstat(descriptor)
        actual = identity or (info.st_dev, info.st_ino)
        if same_leaf(directory, name, actual):
            os.unlink(name, dir_fd=directory)
    except (FileNotFoundError, OSError):
        pass


def write_document(directory, name, content, fault):
    valid_name(name)
    flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW
    descriptor = os.open(name, flags, 0o400, dir_fd=directory)
    item = [descriptor, name, None]
    try:
        if fault == "post_open_pre_identity":
            fault = None
            raise RuntimeError("REAL_E2_TEST_POST_OPEN_FAILURE")
        info = os.fstat(descriptor)
        item[2] = (info.st_dev, info.st_ino)
        remaining = content.encode("utf8")
        while remaining:
            remaining = remaining[os.write(descriptor, remaining):]
        os.fsync(descriptor)
        os.fchmod(descriptor, 0o400)
        final = os.fstat(descriptor)
        if final.st_nlink != 1 or stat.S_IMODE(final.st_mode) != 0o400 or (final.st_dev, final.st_ino) != item[2]:
            reject()
        return item, fault
    except Exception:
        remove_owned(directory, item)
        os.close(descriptor)
        raise


def absolute_parts(path):
    if not os.path.isabs(path):
        reject("REAL_E2_CANONICAL_PATH_REQUIRED")
    return [name for name in path.split("/") if name]


def confirm_path(anchor, parts, expected):
    cursor = os.dup(anchor)
    try:
        for index, name in enumerate(parts):
            child = os.open(name, DIR_FLAGS, dir_fd=cursor)
            os.close(cursor)
            cursor = child
            if descriptor_identity(child) != expected[index + 1]:
                reject("REAL_E2_PATH_RACE")
    finally:
        os.close(cursor)


def swap_parent(descriptors, parts):
    if not parts:
        reject("REAL_E2_TEST_FAULT_INVALID")
    parent, name = descriptors[-2], parts[-1]
    os.rename(name, f"{name}.held", src_dir_fd=parent, dst_dir_fd=parent)
    os.mkdir(name, 0o700, dir_fd=parent)


def publish(payload):
    anchor = os.open("/", DIR_FLAGS)
    root_parts = absolute_parts(payload["root"])
    root_descriptors = open_path(anchor, root_parts, safe=False)
    root = root_descriptors[-1]
    descriptors = []
    written = []
    try:
        directory_identity(root)
        root_identities = [descriptor_identity(anchor)] + [descriptor_identity(item) for item in root_descriptors[1:]]
        descriptors = open_path(root, payload["parts"], payload["action"] == "prepare")
        identities = [directory_identity(item) for item in descriptors]
        if payload["action"] == "prepare":
            os.fchmod(descriptors[-1], 0o700)
            directory_identity(descriptors[-1], 0o700)
        elif payload["action"] == "publish":
            fault = payload.get("testFault")
            if fault == "root_swap":
                swap_parent(root_descriptors, root_parts)
                fault = None
            if fault == "parent_swap":
                swap_parent(descriptors, payload["parts"])
                fault = None
            for name, content in payload["documents"]:
                item, fault = write_document(descriptors[-1], name, content, fault)
                written.append(item)
            os.fsync(descriptors[-1])
        elif payload["action"] == "cleanup":
            name, expected = payload["leaf"], tuple(payload["identity"])
            if same_leaf(descriptors[-1], name, expected):
                os.unlink(name, dir_fd=descriptors[-1])
        confirm_path(anchor, root_parts, root_identities)
        confirm_path(root, payload["parts"], identities)
        return [[item[2][0], item[2][1]] for item in written]
    except Exception:
        for item in reversed(written):
            remove_owned(descriptors[-1], item)
        raise
    finally:
        for item in written:
            os.close(item[0])
        for descriptor in reversed(descriptors[1:]):
            os.close(descriptor)
        for descriptor in reversed(root_descriptors):
            os.close(descriptor)


try:
    print(json.dumps({"identities": publish(json.load(sys.stdin))}))
except Exception as error:
    print(str(error), file=sys.stderr)
    sys.exit(3)
