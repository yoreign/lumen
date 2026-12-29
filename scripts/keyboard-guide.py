#!/usr/bin/env python3
"""Rebuild the two-sided Lumen keyboard guide with the field guide dependencies."""

import os
from io import BytesIO
from math import cos, pi, sin
from pathlib import Path

from PIL import Image
from reportlab import rl_config
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfgen.canvas import Canvas

from print_fonts import install_font

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "output/pdf/lumen-keyboard-guide.pdf"
W, H, L, R = 612, 792, 36, 576
INK, BODY, MUTED = "#152524", "#303E3E", "#556160"
RULE, WHITE, CLOUD = "#D9DEDB", "#FFFFFF", "#F7F7F3"
RUST, PLUM, BLUE, GREEN = "#A7371A", "#813957", "#264F80", "#076047"
SANS, LABEL, DISPLAY = "LumenText", "LumenLabel", "LumenTitle"
TITLE = "Lumen study paths and keyboard reference"


def width(text, face, size):
    return pdfmetrics.stringWidth(text, face, size)


class Sheet:
    def __init__(self):
        self.pdf = Canvas(str(OUTPUT), pagesize=(W, H), pageCompression=1, invariant=1,
                          initialFontName=SANS, lang="en")
        self.pdf.setTitle(TITLE)
        self.pdf.setAuthor("Lumen Editions")
        self.pdf.setSubject("Four ways to study one idea and a printable keyboard reference.")

    def text(self, x, y, value, face=SANS, size=11, color=BODY, align="left", limit=None):
        measured = width(value, face, size)
        if limit is not None:
            assert measured <= limit + .2, (value, measured, limit)
        x -= {"left": 0, "right": measured, "center": measured / 2}[align]
        assert L-1 <= x and x+measured <= R+1 and 25 < y < H - 25, (value, x, y, measured)
        self.pdf.setFont(face, size)
        self.pdf.setFillColor(HexColor(color))
        self.pdf.drawString(x, H-y, value)

    def copy(self, x, y, span, value, max_lines=2, size=11.15, leading=15.7, color=BODY):
        lines = []
        current = ""
        for word in value.split():
            candidate = (current + " " + word).strip()
            if width(candidate, SANS, size) > span:
                lines.append(current)
                current = word
            else:
                current = candidate
        lines.append(current)
        assert len(lines) <= max_lines, (lines, span)
        for idx, line in enumerate(lines):
            self.text(x, y+leading*idx, line, SANS, size, color, limit=span)

    def rect(self, x, y, w, h, color, r=0):
        self.pdf.setFillColor(HexColor(color))
        self.pdf.roundRect(x, H-y-h, w, h, r, stroke=0, fill=1)

    def line(self, y, x=L, end=R):
        self.pdf.setLineWidth(.65)
        self.pdf.setStrokeColor(HexColor(RULE))
        self.pdf.line(x, H-y, end, H-y)

    def key(self, x, mid, label, color=INK, paper="#EFF1EE", size=9.4, height=16.5, minimum=20):
        w = max(minimum, width(label, LABEL, size) + 11)
        self.rect(x, mid-height/2, w, height, paper, 4)
        self.text(x+w/2, mid+size*.34, label, LABEL, size, color, "center")
        return w

    def header(self, label, phrase, num):
        self.pdf.bookmarkPage(label)
        self.pdf.addOutlineEntry(phrase, label, level=0)
        self.pdf.setStrokeColor(HexColor("#DE532C"))
        self.pdf.setLineWidth(1.75)
        self.pdf.setLineCap(1)
        for n in range(16):
            angle = n * pi/8
            x, y = cos(angle), sin(angle)
            self.pdf.line(L+11+3.9*x, H-40+3.9*y, L+11+10.75*x, H-40+10.75*y)
        self.text(L+29, 46, "Lumen", LABEL, 18, INK)
        self.text(R, 43, label.upper(), LABEL, 9.5, MUTED, "right")
        self.line(60)
        self.text(L, 103, phrase, DISPLAY, 35, INK)
        self.number = num

    def finish(self, caption):
        self.line(742)
        self.text(L, 761, caption, SANS, 9.4, MUTED)
        self.text(R, 761, f"0{self.number}   /   02", LABEL, 9.4, INK, "right")
        self.pdf.showPage()

    def art(self, image, x, y, w, h, horizontal, vertical):
        # Embed the complete illustration. Clip its PDF frame, like the guide in the app.
        stream = BytesIO()
        with Image.open(ROOT / "public" / (image + ".webp")) as original:
            scale = max(w/original.width, h/original.height)
            iw, ih = original.width*scale, original.height*scale
            original.convert("RGB").save(stream, format="JPEG", quality=85, optimize=True)
        stream.seek(0)
        self.pdf.saveState()
        frame = self.pdf.beginPath()
        frame.roundRect(x, H-y-h, w, h, 7)
        self.pdf.clipPath(frame, stroke=0, fill=0)
        self.pdf.drawImage(ImageReader(stream), x-(iw-w)*horizontal,
                           H-y-ih+(ih-h)*vertical, iw, ih)
        self.pdf.restoreState()

    def mode(self, number, image, pos, name, intent, color, instructions, question):
        y = 173 + (number-1)*111
        if number > 1:
            self.line(y-11)
        self.art(image, L, y, 104, 89, *pos)
        x = 157
        self.key(x, y+12, str(number), WHITE, color, 12, 22, 22)
        self.text(x+31, y+20, name, DISPLAY, 22, INK)
        self.text(R, y+16, intent.upper(), LABEL, 9.2, color, "right")
        self.copy(x, y+41, R-x, instructions)
        self.text(x, y+80, question, DISPLAY, 12.7, color, limit=R-x)

    def paths(self):
        self.header("Ten-minute study guide", "One idea, four ways", 1)
        self.copy(L, 129, R-L,
                  "Press G then T for the Study guide. Choose Retrieval practice and try a number below. "
                  "Press Esc to close a review or dialog. Outside text fields, G T returns to the guide.",
                  size=11.65, leading=17)
        self.mode(1, "valley", (.82, .5), "Desk", "Retrieve", RUST,
                  "Press Space to start guided practice. Answer, then press Space to reveal. "
                  "Rate with 1 to 4. Practice leaves your schedule unchanged.",
                  "How could you check what you know without looking at the book?")
        self.mode(2, "atlas", (.5, .5), "Atlas", "Connect", PLUM,
                  "Press Q to hide the neighbors. List ideas, one per line. "
                  "Use Ctrl + Enter to check your list. Mark the ideas you remembered.",
                  "How does spacing change the way you practice retrieval?")
        self.mode(3, "moon", (.5, .26), "Flow", "Explain", BLUE,
                  "Press Space to start, read the note, then press Space to hide it. "
                  "Write an example. Use Ctrl + Enter to check and then connect ideas.",
                  "Where could you use this idea in the next 24 hours?")
        self.mode(4, "crane", (.55, .48), "Studio", "Synthesize", GREEN,
                  "Read the board. Choose Hide sources. Write from memory. Use Ctrl + Enter "
                  "to check your draft against one claim and one complication.",
                  "What makes a memory last, and where might your explanation fail?")
        self.rect(L, 622, R-L, 102, CLOUD, 9)
        self.text(49, 644, "Before you leave", DISPLAY, 16.2, INK)
        self.text(49, 665, "Trial file", LABEL, 10.2, RUST)
        self.copy(135, 665, R-149,
                  "Finish drafts. Use Backup options, then Export backup. Closing or reloading "
                  "the trial clears its library.", size=10.35, leading=13.7)
        self.text(49, 697, "Daily library", LABEL, 10.2, GREEN)
        self.copy(135, 697, R-149,
                  "Return to the same address and browser profile. Export a private backup in Settings "
                  "before moving computers. Restore replaces the destination library.",
                  size=10.35, leading=13.7)
        self.finish("On Mac, use Cmd instead of Ctrl. Turn over for the keyboard reference.")

    def group(self, x, y, title, pairs, color):
        self.text(x, y, title, DISPLAY, 17.5, color)
        self.line(y+8, x, x+255)
        for i, (key, action) in enumerate(pairs):
            pos = y+23 + 20.3*i
            self.key(x, pos, key)
            self.text(x+85, pos+3.6, action, SANS, 10.3, INK, limit=170)
            assert width(key, LABEL, 9.4) <= 68, key

    def shortcuts(self):
        self.header("Quick reference", "Keyboard shortcuts", 2)
        self.text(L, 125,
                  "Use letters outside text fields. Press G, then a destination letter. "
                  "On Mac, use Cmd instead of Ctrl.", SANS, 10.5, BODY, limit=R-L)
        self.rect(L, 141, R-L, 62, CLOUD, 8)
        places = [
            ("D", "Desk"), ("L", "Library"), ("N", "Notes"), ("M", "Atlas"),
            ("C", "Cards"), ("F", "Flow"), ("S", "Studio"), ("U", "Discover"),
            ("T", "Guide"), ("P", "Compare"), ("O", "Last save"), ("B", "Timer"),
        ]
        for i, (letter, name) in enumerate(places):
            x, y = 47 + (i%6)*87.4, 160 + (i//6)*24
            self.key(x, y, "G "+letter, GREEN, "#DFECE6", 9.1, 16)
            self.text(x+31, y+3.4, name, SANS, 9.8, INK, limit=50)

        self.group(L, 231, "Read and capture", [
            ("J / K", "Scroll forward or back"),
            ("Left / Right", "Turn page or section"),
            ("B", "Set or remove a bookmark"),
            ("Shift + B", "Name and revisit bookmarks"),
            ("S", "Select a passage"),
            ("Up / Down", "Move a selection, Shift extends"),
            ("H", "Highlight selected words"),
            ("N / C / M", "Make a note, card or margin note"),
            ("Shift + F", "Study the selection in Flow"),
        ], RUST)
        self.group(321, 231, "Notes and Atlas", [
            ("[[", "Link a title while writing"),
            ("Ctrl + Enter", "Save a note or card"),
            ("X", "Extract an idea in Notes"),
            ("U", "Discover other connections"),
            ("P", "Send this idea to Studio"),
            ("Arrows", "Move across the map"),
            ("B / L", "Branch or connect in Atlas"),
            ("Y", "Describe a map link"),
            ("Q / I", "Recall the map or make a card"),
        ], PLUM)
        self.group(L, 454, "Flow and Studio", [
            ("Space", "Start Flow or hide the source"),
            ("Ctrl + Enter", "Advance while writing in Flow"),
            ("U", "Find related notes at Connect"),
            ("/", "Collect material in Studio"),
            ("J / K", "Choose a board item"),
            ("Shift + Arrows", "Move the selected item"),
            ("W", "Write your synthesis"),
            ("Ctrl + Enter", "Reveal or submit in Studio"),
        ], BLUE)
        self.group(321, 454, "Scheduled review", [
            ("Space", "Start from the regular Desk"),
            ("T", "Type an answer from memory"),
            ("Space / Enter", "Reveal, then rate Good"),
            ("E", "Edit the current card"),
            ("B / F", "Bury for today or flag"),
            ("Z", "Undo a rating or burial"),
            ("Esc", "End the current review"),
            ("D", "Set the new card limit on Desk"),
        ], GREEN)

        self.line(642)
        grades = [
            ("Again", "Missed or needed help", "#A6372E"),
            ("Hard", "Correct but difficult", "#895108"),
            ("Good", "Right with usual effort", GREEN),
            ("Easy", "Correct at once", BLUE),
        ]
        for i, (name, details, color) in enumerate(grades):
            x = L + 137*i
            self.key(x, 666, str(i+1), WHITE, color, 11, 19, 19)
            self.text(x+26, 670, name, LABEL, 11.7, color)
            self.text(x, 693, details, SANS, 10.25, INK, limit=128)
        self.text(L, 722, "Use Again for a miss. Hard still means you recalled the answer.", LABEL, 10.5, INK)
        self.finish("Press ? for help in the current view. Ctrl + K searches your library and commands.")

    def write(self):
        self.paths()
        self.shortcuts()
        self.pdf.save()


if __name__ == "__main__":
    os.environ.setdefault("SOURCE_DATE_EPOCH", "1798502400")
    rl_config.useA85 = 0
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    install_font(SANS, "inter", 460, 14)
    install_font(LABEL, "inter", 665, 17)
    install_font(DISPLAY, "source-serif-4", 555, 41)
    Sheet().write()
    print(f"{OUTPUT} · 2 pages · {OUTPUT.stat().st_size:,} bytes")
