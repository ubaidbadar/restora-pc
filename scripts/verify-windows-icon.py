"""Verify the primary embedded Windows icon against the checked-in Restora ICO."""
import struct
import sys
from pathlib import Path

import pefile


def source_images(path):
    data = Path(path).read_bytes()
    reserved, kind, count = struct.unpack_from("<HHH", data)
    if reserved != 0 or kind != 1 or not count:
        raise ValueError("Invalid source ICO")
    images = set()
    for index in range(count):
        length, offset = struct.unpack_from("<II", data, 6 + 16 * index + 8)
        images.add(data[offset:offset + length])
    return images


def primary_icon_images(path):
    with pefile.PE(path) as exe:
        resources = {entry.id: entry.directory.entries for entry in exe.DIRECTORY_ENTRY_RESOURCE.entries}
        groups = resources[pefile.RESOURCE_TYPE["RT_GROUP_ICON"]]
        images = resources[pefile.RESOURCE_TYPE["RT_ICON"]]
        # Windows uses the first group for the executable's default icon.
        group = groups[0].directory.entries[0].data.struct
        payload = exe.get_data(group.OffsetToData, group.Size)
        reserved, kind, count = struct.unpack_from("<HHH", payload)
        if reserved != 0 or kind != 1 or not count:
            raise ValueError("Invalid embedded icon group")
        by_id = {entry.id: entry.directory.entries[0].data.struct for entry in images}
        result = set()
        for index in range(count):
            resource_id = struct.unpack_from("<H", payload, 6 + 14 * index + 12)[0]
            resource = by_id[resource_id]
            result.add(exe.get_data(resource.OffsetToData, resource.Size))
        return result


if __name__ == "__main__":
    expected = source_images(sys.argv[1])
    for filename in sys.argv[2:]:
        actual = primary_icon_images(filename)
        if not actual or not actual.issubset(expected):
            raise SystemExit(f"FAIL: {filename} does not embed the Restora source icon as its primary icon")
        print(f"PASS: {filename} embeds {len(actual)} Restora icon image(s)")
