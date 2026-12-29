"""Rebuild only the original small Anki package test inputs in a separate directory."""
from pathlib import Path
import struct
import sys
import tempfile
import zlib

from anki.collection import Collection, DeckIdLimit, ExportAnkiPackageOptions
import genanki

out = Path(sys.argv[1]).resolve()
out.mkdir(parents=True, exist_ok=True)
if any(out.iterdir()):
    raise SystemExit('Choose an empty output directory.')


def pixel():
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))
    return (bytes.fromhex('89504e470d0a1a0a') + chunk(b'IHDR', struct.pack('>IIBBBBB', 2, 2, 8, 2, 0, 0, 0))
        + chunk(b'IDAT', zlib.compress(bytes.fromhex('0018533492d9c60092d9c6185334'))) + chunk(b'IEND', b''))

basic = [
    ('Basic', 'What describes the steepness of a straight line?', 'Its slope.'),
    ('Basic', 'Which sample is warmer, <b>7 °C</b> or 3 °C?', '7 °C.<br>It is 4 °C warmer.'),
    ('Basic', 'What does 3 &lt; 5 mean?', '<div>Three is smaller than five.</div><div>3 &amp; 5 are odd.</div>'),
]
mixed = basic + [
    ('Basic (and reversed card)', 'Opposite sides of a parallelogram', 'Parallel pairs'),
    ('Basic (optional reversed card)', 'The earliest light of day', 'Dawn', 'yes'),
    ('Basic (optional reversed card)', 'Name the point directly overhead.', 'The zenith.', ''),
    ('Basic (type in the answer)', 'How many hours make a day?', '24'),
    ('Cloze', 'A triangle has {{c1::three}} sides and {{c2::three::count}} corners.', 'Count each edge once.'),
    ('Cloze', 'Unlike {{c1::north}}, {{c1::south}} points towards the Antarctic.', ''),
    ('Basic', '<img src="checker.png">', 'Alternating teal squares.'),
    ('Basic', 'Describe the pattern. <img src="checker.png">', 'Adjacent squares alternate shades.'),
]

with tempfile.TemporaryDirectory() as root:
    collection = Collection(str(Path(root) / 'collection.anki2'))
    try:
        did = collection.decks.add_normal_deck_with_name('Lab journal::Patterns – Δ').id
        collection.media.write_data('checker.png', pixel())
        for model, *fields in mixed:
            note = collection.new_note(collection.models.by_name(model))
            note.fields[:] = fields
            note.tags = ['local_qa', 'learning']
            collection.add_note(note, did)
        for name, legacy in [('mixed-modern', False), ('mixed-legacy-scheduled', True)]:
            collection.export_anki_package(
                out_path=str(out / (name + '.apkg')),
                options=ExportAnkiPackageOptions(
                    with_scheduling=legacy, with_deck_configs=legacy,
                    with_media=True, legacy=legacy,
                ),
                limit=DeckIdLimit(deck_id=did),
            )
    finally:
        collection.close()

deck = genanki.Deck(2140659949, 'Field notes')
for _, front, back in basic:
    deck.add_note(genanki.Note(model=genanki.BASIC_MODEL, fields=[front, back], tags=['local_qa']))
genanki.Package(deck).write_to_file(str(out / 'basic-legacy1.apkg'), timestamp=1750000000)
