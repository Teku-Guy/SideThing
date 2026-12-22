"""Stock eMMC layout of the Car Thing, and the file helpers both PC-only tools share.

Nothing in this module talks to a device or to USB. It reads and hashes files on the PC.

The stock partition table is written down ONCE, here, and every range the tools use
(the capture files, the gaps, the restore steps) is derived from it.

Sources, at pinned commits:
- F:  JoeyEamigh/flashthing 80146130826532482d703d8f351fb2aede0bf54a
- UB: spsgsb/uboot fd61b37038ab815bf62a62fc1231f3df2ff68334
"""

import hashlib
import os
import struct
from collections import namedtuple

# Bytes per sector. The tests shrink this one constant so that synthetic captures stay
# small while every sector number stays the real one. Never change it for real files.
SECTOR_BYTES = 512

Partition = namedtuple("Partition", "name offset size size_alt flags")  # sectors; flags as the table stores them

# F: lib/src/partitions.rs#L21-L111. Its `offset` field is commented "in bytes" there,
# but the numbers are 512-byte sectors: reserved is at 73728 sectors = 36 MiB, which is
# MMC_RESERVED_OFFSET in UB: include/emmc_partitions.h#L61.
#
# The last column is the entry's flags word (`mask_flags`), which flashthing does not have.
# It was read from a device on 2026-12-22 (the partition table at the start of a method B
# `reserved.raw`: 18 entries, version 01.00.00, checksum 0x4337b596). Sources that agree:
# the vendor program's built-in entries `bootloader`, `reserved`, `cache`, `env`, `fip_a`
# and `fip_b` carry 0 (UB: drivers/mmc/aml_emmc_partition.c#L104-L112), and 1 and 4 are
# STORE_CODE and STORE_DATA (UB: include/storage.h#L19-L21). One device is the only
# evidence for the twelve entries that are not built in.
STOCK_PARTITIONS = (
    Partition("bootloader", 0, 4096, None, 0),
    Partition("reserved", 73728, 131072, None, 0),
    Partition("cache", 221184, 0, None, 0),
    Partition("env", 237568, 16384, None, 0),
    Partition("fip_a", 270336, 8192, None, 0),
    Partition("fip_b", 294912, 8192, None, 0),
    Partition("logo", 319488, 16384, None, 1),
    Partition("dtbo_a", 352256, 8192, None, 1),
    Partition("dtbo_b", 376832, 8192, None, 1),
    Partition("vbmeta_a", 401408, 2048, None, 1),
    Partition("vbmeta_b", 419840, 2048, None, 1),
    Partition("boot_a", 438272, 32768, None, 1),
    Partition("boot_b", 487424, 32768, None, 1),
    Partition("system_a", 536576, 1056856, None, 1),
    Partition("system_b", 1609816, 1056856, None, 1),
    Partition("misc", 2683056, 16384, None, 1),
    Partition("settings", 2715824, 524288, None, 1),
    Partition("data", 3256496, 4476752, 4378448, 4),  # some devices have a smaller data partition
)

# What the device's own table stores for `bootloader` is NOT flashthing's 4096. The raw
# `amlmmc part 1` output and the kernel log quoted in bishopdynamics/superbird-tool,
# superbird_partitions.py at 6f62d6c, show 8192 sectors (size 0x400000), and the vendor
# source agrees: MMC_BOOT_DEVICE_SIZE is 4 MiB (UB: include/emmc_partitions.h#L41), and
# 4 MiB plus the 32 MiB MMC_BOOT_PARTITION_RESERVED puts `reserved` at 36 MiB. The 4096
# above is the 2 MiB a tool reads or writes there, and stays in use for that arithmetic.
# Every other entry of that output equals the table above. `data` has the two sizes above;
# nothing else in the stored table is known to differ between units. The table read from a
# device on 2026-12-22 has 8192 here too, and build_mpt(stock_mpt_entries(end)) is byte for
# byte its 1304 bytes.
STORED_BOOTLOADER_SECTORS = 8192

BOOT_SECTOR_CHOICES = (4096, 8192)  # 2 MiB or 4 MiB boot partitions
BOOT_IMAGE_SECTORS = 4096  # bootloader.dump and superbird-boot.bin are 2 MiB
FIRST_STAGE_FIRST_SECTOR = 1  # the first stage starts at byte 512 of a boot partition
FIRST_STAGE_SECTORS = 128  # and is 64 KiB long
ENV_SAVE_SECTORS = 128  # the vendor program's own `env save` writes the first 64 KiB of env
# F: lib/src/config.rs#L325-L326: hwpart 1 = boot0, 2 = boot1.
BOOT_HWPART = {"boot0.raw": 1, "boot1.raw": 2}

MANIFEST_NAME = "SHA256SUMS"


def partition(name):
    for part in STOCK_PARTITIONS:
        if part.name == name:
            return part
    raise KeyError(name)


def stock_ends():
    """The two sectors where stock `data` can end."""
    data = partition("data")
    return (data.offset + data.size, data.offset + data.size_alt)


FileSpec = namedtuple("FileSpec", "name area first sectors")  # area: user, boot0 or boot1


def user_start_spec():
    """Sector 0 up to where `reserved` begins."""
    return FileSpec("user-start.raw", "user", 0, partition("reserved").offset)


def reserved_spec():
    part = partition("reserved")
    return FileSpec("reserved.raw", "user", part.offset, part.size)


def env_spec(name="env.dump"):
    part = partition("env")
    return FileSpec(name, "user", part.offset, part.size)


def gap_specs():
    """Every stretch between `reserved` and `data` that belongs to no partition."""
    gaps = []
    reserved = partition("reserved")
    cursor = reserved.offset + reserved.size
    later = sorted((p for p in STOCK_PARTITIONS if p.offset > reserved.offset), key=lambda p: p.offset)
    for part in later:
        if part.size == 0:  # `cache` has no sectors of its own; it sits inside a gap
            continue
        if part.offset < cursor:
            raise ValueError("stock partitions overlap at " + part.name)
        if part.offset > cursor:
            gaps.append(FileSpec("gap-before-%s.raw" % part.name, "user", cursor, part.offset - cursor))
        cursor = part.offset + part.size
    return gaps


def boot_specs(boot_sectors):
    return [FileSpec("boot0.raw", "boot0", 0, boot_sectors), FileSpec("boot1.raw", "boot1", 0, boot_sectors)]


class LayoutError(ValueError):
    """The numbers given for this unit cannot be right."""


class CaptureSpec:
    """The numbers recorded for one unit, and the files a capture of it must hold."""

    def __init__(self, boot_sectors, user_sectors, end_sectors):
        if boot_sectors not in BOOT_SECTOR_CHOICES:
            raise LayoutError("boot partition size must be 4096 or 8192 sectors, not %r" % (boot_sectors,))
        if end_sectors not in stock_ends():
            raise LayoutError(
                "the end of data must be %d or %d (stock), not %r" % (stock_ends() + (end_sectors,))
            )
        if user_sectors < end_sectors:
            raise LayoutError(
                "the user area (%d sectors) ends before data does (%d): something is wrong"
                % (user_sectors, end_sectors)
            )
        self.boot_sectors = boot_sectors
        self.user_sectors = user_sectors
        self.end_sectors = end_sectors

    def tail_spec(self):
        if self.user_sectors > self.end_sectors:
            return FileSpec("gap-tail.raw", "user", self.end_sectors, self.user_sectors - self.end_sectors)
        return None

    def all_gap_specs(self):
        gaps = gap_specs()
        tail = self.tail_spec()
        if tail is not None:
            gaps.append(tail)
        return gaps

    def expected_files(self):
        """In the order the capture block of the specification writes them."""
        return [user_start_spec(), reserved_spec()] + self.all_gap_specs() + boot_specs(self.boot_sectors)


# --- inside `reserved` -------------------------------------------------------------

Region = namedtuple("Region", "label first sectors kind")

KIND_TABLE = "partition table"
KIND_KEY = "key area"
KIND_PATTERN = "test pattern"
KIND_OTHER = "other"

# UB: include/emmc_partitions.h#L58-L60, #L86-L135 and
# drivers/mmc/aml_emmc_partition.c#L115-L142, in 512-byte sectors.
_RESERVED_NAMED = (
    Region("partition table", 0, 32, KIND_TABLE),  # MMC_TABLE_OFFSET 0, 16 KiB
    Region("key area", 32, 512, KIND_KEY),  # EMMCKEY_RESERVE_OFFSET 16 KiB, 256 KiB
    Region("test pattern at 3 MiB (pattern)", 6144, 256, KIND_PATTERN),  # CALI_PATTERN, 128 KiB
    Region("device tree copy at 4 MiB", 8192, 1024, KIND_OTHER),  # DTB area, two copies of 256 KiB
    Region("fastboot context at 5 MiB", 10240, 1, KIND_OTHER),
    Region("test pattern at 6 MiB (magic)", 12288, 256, KIND_PATTERN),
    Region("test pattern at 7 MiB (random)", 14336, 256, KIND_PATTERN),
    Region("DDR parameters at 8 MiB", 16384, 4, KIND_OTHER),
)


def _fill(named, total, filler):
    """Named regions plus one filler region for every stretch between them."""
    regions = []
    cursor = 0
    for region in named:
        if region.first < cursor:
            raise ValueError("regions overlap at " + region.label)
        if region.first > cursor:
            regions.append(Region(filler, cursor, region.first - cursor, KIND_OTHER))
        regions.append(region)
        cursor = region.first + region.sectors
    if cursor > total:
        raise ValueError("regions run past the end")
    if cursor < total:
        regions.append(Region(filler, cursor, total - cursor, KIND_OTHER))
    return regions


def reserved_regions():
    return _fill(_RESERVED_NAMED, partition("reserved").size, "area with no name in the vendor source")


def user_start_regions():
    boot = partition("bootloader").size
    named = (
        Region("sector 0", 0, 1, KIND_OTHER),
        Region("bootloader copy (sectors 1 to %d)" % boot, 1, boot, KIND_OTHER),
        Region(
            "rest of the bootloader partition (to sector %d)" % (STORED_BOOTLOADER_SECTORS - 1),
            1 + boot,
            STORED_BOOTLOADER_SECTORS - 1 - boot,
            KIND_OTHER,
        ),
    )
    return _fill(named, user_start_spec().sectors, "stretch outside every partition")


def boot_regions(boot_sectors):
    named = (
        Region("spacer sector 0", 0, 1, KIND_OTHER),
        Region("first stage (64 KiB)", FIRST_STAGE_FIRST_SECTOR, FIRST_STAGE_SECTORS, KIND_OTHER),
    )
    return _fill(named, boot_sectors, "signed bundle and the rest")


def env_regions():
    named = (Region("first 64 KiB (what the vendor program's own env save writes)", 0, ENV_SAVE_SECTORS, KIND_OTHER),)
    return _fill(named, partition("env").size, "after the first 64 KiB")


def regions_for(spec):
    if spec.name == "reserved.raw":
        return reserved_regions()
    if spec.name == "user-start.raw":
        return user_start_regions()
    if spec.area in ("boot0", "boot1"):
        return boot_regions(spec.sectors)
    if spec.first == partition("env").offset and spec.sectors == partition("env").size:
        return env_regions()
    return [Region("whole file", 0, spec.sectors, KIND_OTHER)]


# --- the Amlogic partition table (MPT) at the start of `reserved` -------------------
#
# UB: drivers/mmc/aml_emmc_partition.c#L80-L86 (what is stored):
#     struct ptbl_rsv { char magic[4]; unsigned char version[12];
#                       unsigned int count; int checksum;
#                       struct partitions partitions[MAX_MMC_PART_NUM]; };
# UB: include/storage.h#L51-L56 (one entry, 40 bytes on a 64-bit little-endian build):
#     struct partitions { char name[16]; uint64_t size; uint64_t offset;
#                         unsigned mask_flags; };          /* + 4 bytes of padding */
# UB: include/emmc_partitions.h#L31, #L66-L71: 32 entries, magic "MPT",
#     versions "01.00.00" and "01.02.00". Sizes and offsets are in bytes.
# Checksum, UB: drivers/mmc/aml_emmc_partition.c#L380-L410: version 1 adds up the ten
#     32-bit words of the FIRST entry, once per entry in use (a bug the vendor keeps on
#     purpose); version 2 adds up the words of every entry in use.

MPT_MAGIC = b"MPT\0"
MPT_VERSIONS = {b"01.00.00": 1, b"01.02.00": 2}
MPT_MAX_ENTRIES = 32
_MPT_HEADER = struct.Struct("<4s12sIi")
_MPT_ENTRY = struct.Struct("<16sQQI4x")
MPT_BYTES = _MPT_HEADER.size + MPT_MAX_ENTRIES * _MPT_ENTRY.size  # 1304

MptEntry = namedtuple("MptEntry", "name size_bytes offset_bytes mask_flags")
Mpt = namedtuple("Mpt", "version count checksum computed entries")


class MptError(ValueError):
    """The bytes are not a partition table the vendor program would accept."""


def mpt_checksum(raw_entries, count, version):
    """raw_entries: the bytes of the entry array. Returns an unsigned 32-bit sum."""
    size = _MPT_ENTRY.size
    if version == 1:
        words = struct.unpack("<10I", raw_entries[:size])
        return (sum(words) * count) & 0xFFFFFFFF
    words = struct.unpack("<%dI" % (count * size // 4), raw_entries[: count * size])
    return sum(words) & 0xFFFFFFFF


def parse_mpt(data):
    """Parse the table from the first bytes of reserved.raw. Raises MptError."""
    if len(data) < MPT_BYTES:
        raise MptError("only %d bytes, a table needs %d" % (len(data), MPT_BYTES))
    magic, version_raw, count, checksum = _MPT_HEADER.unpack_from(data, 0)
    if magic != MPT_MAGIC:
        raise MptError("does not start with MPT: %r" % (magic,))
    version_text = version_raw.split(b"\0", 1)[0]
    if version_text not in MPT_VERSIONS:
        raise MptError("unknown version text %r" % (version_text,))
    version = MPT_VERSIONS[version_text]
    if count > MPT_MAX_ENTRIES:
        raise MptError("%d entries, the format holds at most %d" % (count, MPT_MAX_ENTRIES))
    raw_entries = data[_MPT_HEADER.size : MPT_BYTES]
    entries = []
    for index in range(count):
        name, size, offset, flags = _MPT_ENTRY.unpack_from(raw_entries, index * _MPT_ENTRY.size)
        entries.append(MptEntry(name.split(b"\0", 1)[0].decode("ascii", "replace"), size, offset, flags))
    computed = mpt_checksum(raw_entries, count, version)
    return Mpt(version, count, checksum & 0xFFFFFFFF, computed, tuple(entries))


def build_mpt(entries, version_text=b"01.00.00"):
    """The bytes of a table. Used by the tests; the tools never write one to a device."""
    raw = b"".join(
        _MPT_ENTRY.pack(e.name.encode("ascii"), e.size_bytes, e.offset_bytes, e.mask_flags) for e in entries
    )
    raw = raw.ljust(MPT_MAX_ENTRIES * _MPT_ENTRY.size, b"\0")
    checksum = mpt_checksum(raw, len(entries), MPT_VERSIONS[version_text])
    return struct.pack("<4s12sII", MPT_MAGIC, version_text, len(entries), checksum) + raw


def stock_mpt_entries(end_sectors):
    """The stock table as MPT entries, for a unit whose data ends at end_sectors."""
    entries = []
    for part in STOCK_PARTITIONS:
        size = part.size
        if part.name == "data":
            size = end_sectors - part.offset
        elif part.name == "bootloader":
            size = STORED_BOOTLOADER_SECTORS
        entries.append(MptEntry(part.name, size * SECTOR_BYTES, part.offset * SECTOR_BYTES, part.flags))
    return entries


def mpt_against_stock(mpt, end_sectors):
    """Lines that say where a parsed table departs from the stock one. Empty if it does not."""
    problems = []
    stock = {e.name: e for e in stock_mpt_entries(end_sectors)}
    seen = set()
    for entry in mpt.entries:
        if entry.name in seen:
            problems.append("entry %s appears twice" % entry.name)
            continue
        seen.add(entry.name)
        want = stock.get(entry.name)
        if want is None:
            problems.append("entry %s is not in the stock table" % entry.name)
            continue
        if entry.offset_bytes != want.offset_bytes:
            problems.append(
                "entry %s starts at byte %d, stock is %d (sector %d)"
                % (entry.name, entry.offset_bytes, want.offset_bytes, want.offset_bytes // SECTOR_BYTES)
            )
        if entry.size_bytes != want.size_bytes:
            problems.append(
                "entry %s is %d bytes long, stock is %d (%d sectors)"
                % (entry.name, entry.size_bytes, want.size_bytes, want.size_bytes // SECTOR_BYTES)
            )
        if entry.mask_flags != want.mask_flags:
            problems.append("entry %s has flags 0x%x, stock is 0x%x" % (entry.name, entry.mask_flags, want.mask_flags))
    for name in stock:
        if name not in seen:
            problems.append("stock entry %s is missing" % name)
    return problems


# --- files, hashes, manifests -------------------------------------------------------

_CHUNK = 1 << 20


def sha256_file(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(_CHUNK), b""):
            digest.update(block)
    return digest.hexdigest()


def read_manifest(folder):
    """SHA256SUMS as {name: hex}. Accepts `sha256sum` text and binary lines. Raises ValueError."""
    path = os.path.join(folder, MANIFEST_NAME)
    entries = {}
    with open(path, "r", encoding="utf-8", newline="") as handle:
        for number, line in enumerate(handle.read().splitlines(), 1):
            if not line:
                continue
            digest, sep, name = line[:64], line[64:66], line[66:]
            if (
                len(digest) != 64
                or any(c not in "0123456789abcdef" for c in digest)
                or sep not in ("  ", " *")
                or not name
                or "/" in name
                or "\\" in name
                or name in (".", "..")
            ):
                raise ValueError("%s line %d is not a sha256sum line" % (MANIFEST_NAME, number))
            if name in entries:
                raise ValueError("%s lists %s twice" % (MANIFEST_NAME, name))
            entries[name] = digest
    return entries


def write_manifest(folder, names):
    """Hash the named files and write SHA256SUMS. Returns {name: hex}."""
    hashes = {name: sha256_file(os.path.join(folder, name)) for name in names}
    with open(os.path.join(folder, MANIFEST_NAME), "x", encoding="utf-8", newline="\n") as handle:
        for name in names:
            handle.write("%s  %s\n" % (hashes[name], name))
    return hashes


def verify_folder(folder, sizes):
    """Check a folder against its own SHA256SUMS and an exact list of files.

    sizes: {name: bytes} for every file the folder must hold (None: any size), and it
    must hold nothing else but SHA256SUMS. Returns (problems, hashes); hashes is {} unless problems is empty.
    """
    problems = []
    if not os.path.isdir(folder):
        return (["%s is not a folder" % folder], {})
    present = set(os.listdir(folder))
    for name in sorted(present - set(sizes) - {MANIFEST_NAME}):
        problems.append("%s: unexpected entry %s" % (folder, name))
    for name in sizes:
        if name not in present:
            problems.append("%s: %s is missing" % (folder, name))
    if MANIFEST_NAME not in present:
        problems.append("%s: no %s, so the folder cannot be verified" % (folder, MANIFEST_NAME))
        return (problems, {})
    try:
        manifest = read_manifest(folder)
    except (OSError, ValueError) as error:
        problems.append("%s: %s" % (folder, error))
        return (problems, {})
    for name in sorted(set(manifest) - set(sizes)):
        problems.append("%s: %s lists %s, which is not expected" % (folder, MANIFEST_NAME, name))
    hashes = {}
    for name, want_bytes in sizes.items():
        path = os.path.join(folder, name)
        if name not in present:
            continue
        if not os.path.isfile(path) or os.path.islink(path):
            problems.append("%s: %s is not a plain file" % (folder, name))
            continue
        have_bytes = os.path.getsize(path)
        if want_bytes is not None and have_bytes != want_bytes:
            problems.append("%s: %s is %d bytes, expected %d" % (folder, name, have_bytes, want_bytes))
            continue
        if name not in manifest:
            problems.append("%s: %s has no line for %s" % (folder, MANIFEST_NAME, name))
            continue
        hashes[name] = sha256_file(path)
        if hashes[name] != manifest[name]:
            problems.append("%s: %s does not match its hash in %s" % (folder, name, MANIFEST_NAME))
    if problems:
        return (problems, {})
    return (problems, hashes)


SpanDiff = namedtuple("SpanDiff", "count first last")  # differing bytes; offsets relative to the span


def compare_span(path_a, offset_a, path_b, offset_b, length):
    """Compare `length` bytes of two files. Returns SpanDiff, or None if they are the same.

    Raises ValueError if either file is too short to hold the span.
    """
    count, first, last, done = 0, None, None, 0
    with open(path_a, "rb") as file_a, open(path_b, "rb") as file_b:
        file_a.seek(offset_a)
        file_b.seek(offset_b)
        while done < length:
            want = min(_CHUNK, length - done)
            block_a, block_b = file_a.read(want), file_b.read(want)
            if len(block_a) != want or len(block_b) != want:
                raise ValueError("a file ends inside the range being compared")
            if block_a != block_b:
                mixed = (int.from_bytes(block_a, "little") ^ int.from_bytes(block_b, "little")).to_bytes(
                    want, "little"
                )
                count += want - mixed.count(0)
                if first is None:
                    first = done + want - len(mixed.lstrip(b"\0"))
                last = done + len(mixed.rstrip(b"\0")) - 1
            done += want
    if count == 0:
        return None
    return SpanDiff(count, first, last)


RegionDiff = namedtuple("RegionDiff", "region count first last")  # offsets are bytes from the file start


def compare_regions(path_a, path_b, regions):
    """Compare two files of the same layout region by region. Returns the regions that differ."""
    found = []
    for region in regions:
        start = region.first * SECTOR_BYTES
        diff = compare_span(path_a, start, path_b, start, region.sectors * SECTOR_BYTES)
        if diff is not None:
            found.append(RegionDiff(region, diff.count, start + diff.first, start + diff.last))
    return found


def is_all_zero(path, offset, length):
    with open(path, "rb") as handle:
        handle.seek(offset)
        done = 0
        while done < length:
            block = handle.read(min(_CHUNK, length - done))
            if not block:
                raise ValueError("a file ends inside the range being read")
            if block.count(0) != len(block):
                return False
            done += len(block)
    return True


def repeated_byte(path, offset, length):
    """The byte value if the range holds one value repeated, else None."""
    value = None
    with open(path, "rb") as handle:
        handle.seek(offset)
        done = 0
        while done < length:
            block = handle.read(min(_CHUNK, length - done))
            if not block:
                raise ValueError("a file ends inside the range being read")
            if value is None:
                value = block[0]
            if block.count(value) != len(block):
                return None
            done += len(block)
    return value


def same_file(path_a, path_b):
    """True if the two paths reach one file or folder, however they are spelled or linked."""
    try:
        return os.path.samefile(path_a, path_b)
    except OSError:  # one of them does not exist
        return os.path.realpath(path_a) == os.path.realpath(path_b)


def mib(sectors):
    return "%.2f MiB" % (sectors * 512 / 1048576.0)
