import json
import os
import stat
import sys


DIRECTORY_FLAGS = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW


def reject():
    raise RuntimeError("TRANSITION_WRITE_UNSAFE")


def directory_identity(descriptor, expected_mode=None):
    details = os.fstat(descriptor)
    unsafe = (
        not stat.S_ISDIR(details.st_mode)
        or details.st_uid != os.getuid()
        or details.st_mode & 0o022
    )
    if unsafe:
        reject()
    if expected_mode is not None and stat.S_IMODE(details.st_mode) != expected_mode:
        reject()
    return details.st_dev, details.st_ino


def open_child(parent, name):
    if not name or name in (".", "..") or "/" in name:
        reject()
    try:
        return os.open(name, DIRECTORY_FLAGS, dir_fd=parent)
    except FileNotFoundError:
        os.mkdir(name, 0o700, dir_fd=parent)
        return os.open(name, DIRECTORY_FLAGS, dir_fd=parent)


def open_path(root, parts):
    descriptors = [root]
    for name in parts:
        child = open_child(descriptors[-1], name)
        directory_identity(child)
        descriptors.append(child)
    return descriptors


def write_document(directory, name, content):
    if not name or name in (".", "..") or "/" in name:
        reject()
    flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW
    descriptor = os.open(name, flags, 0o400, dir_fd=directory)
    try:
        remaining = content.encode("utf8")
        while remaining:
            remaining = remaining[os.write(descriptor, remaining) :]
        os.fsync(descriptor)
        os.fchmod(descriptor, 0o400)
    finally:
        os.close(descriptor)


def confirm_path(root, parts, descriptors):
    cursor = os.dup(root)
    try:
        for index, name in enumerate(parts):
            child = os.open(name, DIRECTORY_FLAGS, dir_fd=cursor)
            os.close(cursor)
            cursor = child
            if directory_identity(child) != directory_identity(descriptors[index + 1]):
                reject()
    finally:
        os.close(cursor)


def publish(payload):
    root = os.open(payload["root"], DIRECTORY_FLAGS)
    descriptors = [root]
    try:
        if directory_identity(root) != tuple(payload["rootIdentity"]):
            reject()
        descriptors = open_path(root, payload["parts"])
        target = descriptors[-1]
        os.fchmod(target, 0o700)
        directory_identity(target, 0o700)
        if sorted(os.listdir(target)) != sorted(payload["prior"]):
            reject()
        for name, content in payload["documents"]:
            write_document(target, name, content)
        os.fsync(target)
        if payload["final"]:
            os.fchmod(target, 0o500)
        confirm_path(root, payload["parts"], descriptors)
    finally:
        check = os.open(payload["root"], DIRECTORY_FLAGS)
        try:
            if directory_identity(check) != tuple(payload["rootIdentity"]):
                reject()
        finally:
            os.close(check)
        for descriptor in reversed(descriptors):
            os.close(descriptor)


publish(json.load(sys.stdin))
