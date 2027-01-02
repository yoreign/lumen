#!/usr/bin/env python3
"""Rebuild the two-sided Lumen keyboard guide with the field guide dependencies.

An optional path writes a preview instead of updating the packaged PDF.
"""

import os
import sys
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
OUTPUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "output/pdf/lumen-keyboard-guide.pdf"
W, H, L, R = 612, 792, 36, 576
INK, BODY, MUTED = "#152524", "#303E3E", "#556160"
RULE, WHITE, CLOUD = "#D9DEDB", "#FFFFFF", "#F7F7F3"
RUST, PLUM, BLUE, GREEN = "#A7371A", "#813957", "#264F80", "#076047"
SANS, LABEL, DISPLAY = "LumenText", "LumenLabel", "LumenTitle"
TITLE = "Lumen study guide and keyboard shortcuts"


def width(text, face, size):
    return pdfmetrics.stringWidth(text, face, size)


class Sheet:
    def __init__(self):
        self.pdf = Canvas(str(OUTPUT), pagesize=(W, H), pageCompression=1, invariant=1,
                          initialFontName=SANS, lang="en")
        self.pdf.setTitle(TITLE)
        self.pdf.setAuthor("Lumen Editions")
        self.pdf.setSubject("A ten-minute exercise from reading to recall, with a printable keyboard reference.")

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

    def instruction(self, x, y, value, size=10.85):
        # Each deliberate line keeps a button name or key combination together.
        # Asterisks mark the controls the reader should look for in Lumen.
        runs = value.split("*")
        assert len(runs) % 2 == 1
        line = self.pdf.beginText(x, H-y)
        line.setFillColor(HexColor(BODY))
        for idx, run in enumerate(runs):
            line.setFont(LABEL if idx % 2 else SANS, size)
            line.textOut(run)
        assert line.getX() <= R, (value, line.getX(), R)
        self.pdf.drawText(line)

    def step(self, number, minutes, image, pos, color, title, question, first, second):
        y = 147 + (number-1)*95
        if number > 1:
            self.line(y-10)
        self.art(image, L, y, 97, 75, *pos)
        x = 150
        self.rect(x, y, 19, 19, color, 9.5)
        self.text(x+9.5, y+13.3, str(number), LABEL, 11.2, WHITE, "center")
        self.text(x+27, y+15, title, DISPLAY, 19.5, INK, limit=R-x-92)
        self.text(R, y+12.5, f"{minutes} MIN", LABEL, 9.6, color, "right")
        self.text(x, y+35, question, DISPLAY, 12.7, color, limit=R-x)
        self.instruction(x, y+52.8, first)
        self.instruction(x, y+68.2, second)

    def paths(self):
        self.header("Ten-minute study guide", "When should I close the book?", 1)
        self.instruction(L, 126,
                         "Press *g* then *t* for the *Study guide*. With examples loaded, choose *Read the passage*.",
                         size=11.65)
        self.step(1, 2, "cover-0", (.5, .81), RUST, "Read the passage",
                  "What changes when the musician puts the score away?",
                  "Read the example in *The Art of Memory*. Choose *See linked main note*.",
                  "Compare the score with the diagram example in *Fluency and familiarity*.")
        self.step(2, 1, "atlas", (.5, .5), PLUM, "Follow a structure note",
                  "Why might a familiar diagram be hard to draw from memory?",
                  "Choose *Add sample structure note*. Press *l* to inspect the backlink",
                  "from *Retrieval practice*. Press *f* to take these two ideas into Flow.")
        self.step(3, 3, "moon", (.5, .09), BLUE, "Explain the pair in Flow",
                  "How can a recall attempt reveal a gap in your understanding?",
                  "Press *Space* to write. Use *Ctrl + Enter* to compare. Refine your explanation.",
                  "Keep *Main note*. You can tick *Also make a flashcard*. Choose *Save main note*.")
        self.step(4, 3, "crane", (.55, .48), GREEN, "Write in Studio",
                  "When will you close the book, and what will you check afterward?",
                  "Press *w* for Studio, then *w* to write. Press *Ctrl + Enter* for *Save synthesis*.",
                  "Check the answer and choose *Save main note and flashcard*.")
        self.step(5, 1, "valley", (.82, .5), RUST, "Practice one flashcard",
                  "What can you recall before you reveal the answer?",
                  "Choose *Open source map*. Press *Shift + R* for practice. Answer, then press",
                  "*Space* to check. Rate with *1 to 4*. Press *Esc* to end practice.")

        self.rect(L, 618, R-L, 106, CLOUD, 9)
        self.text(49, 641, "Before you leave", DISPLAY, 16.2, INK)
        self.text(49, 662, "Trial file", LABEL, 10.2, RUST)
        self.copy(135, 662, R-149,
                  "Finish drafts under New. Use Backup options, then Export backup. Closing or "
                  "reloading the HTML trial clears its library.", size=10.35, leading=13.7)
        self.text(49, 696, "Daily library", LABEL, 10.2, GREEN)
        self.copy(135, 696, R-149,
                  "Return to the same address and browser profile. Keep private backups from "
                  "Settings. Restoring a backup replaces the destination library.",
                  size=10.35, leading=13.7)
        self.finish("On Mac, use Cmd instead of Ctrl. Turn over for the keyboard reference.")

    def group(self, x, y, title, pairs, color):
        self.text(x, y, title, DISPLAY, 17.5, color)
        self.line(y+7, x, x+255)
        for i, (key, action) in enumerate(pairs):
            pos = y+20.8 + 17.6*i
            self.key(x, pos, key, height=15)
            self.text(x+85, pos+3.6, action, SANS, 10.3, INK, limit=170)
            assert width(key, LABEL, 9.4) <= 68, key

    def shortcuts(self):
        self.header("Quick reference", "Keyboard shortcuts", 2)
        self.text(L, 125,
                  "Use lowercase unless Shift is shown. Press g, then a destination key. "
                  "On Mac, use Cmd instead of Ctrl.", SANS, 10.5, BODY, limit=R-L)
        self.rect(L, 139, R-L, 78, CLOUD, 8)
        places = [
            ("D", "Desk"), ("L", "Library"), ("N", "All notes"), ("I", "Inbox"), ("J", "Fleeting note"),
            ("M", "Connections"), ("A", "Maps"), ("F", "Flow"), ("S", "Studio"), ("C", "Flashcards"),
            ("T", "Study guide"), ("U", "Discover"), ("P", "Compare"), ("B", "Focus timer"), ("O", "Last capture"),
        ]
        for i, (letter, name) in enumerate(places):
            x, y = 47 + (i%5)*104.2, 156 + (i//5)*22
            self.key(x, y, "g "+letter.lower(), GREEN, "#DFECE6", 9.3, 16)
            self.text(x+32, y+3.4, name, SANS, 10, INK, limit=67)

        self.group(L, 243, "Reading", [
            ("h / l", "Previous or next page / section"),
            ("j / k", "Scroll down or up"),
            ("s, Up / Down", "Select text, hold Shift to extend"),
            ("Shift + H / u", "Highlight or underline"),
            ("+", "Hold text to join another passage"),
            ("m / Shift + L", "Comment or cite in a main note"),
        ], RUST)
        self.group(321, 243, "Notes and flashcards", [
            ("[[", "Link a title while writing"),
            ("x", "Develop or extract an idea"),
            ("t", "Add a main note to a map"),
            ("Ctrl + .", "Next flashcard suggestion"),
            ("Ctrl + Shift + .", "Use the flashcard suggestion"),
            ("Ctrl + Enter", "Save a note or flashcard"),
        ], RUST)
        self.group(L, 378, "Connections", [
            ("Arrows", "Move between ideas"),
            ("Shift + Arrows", "Follow connected ideas"),
            ("b / l", "Branch or connect main notes"),
            ("y / x", "Label or explain a link"),
            ("q / i", "Recall links or create flashcard"),
            ("0", "Fit the graph to the screen"),
        ], PLUM)
        self.group(321, 378, "Map steps", [
            ("j / k", "Select the next or previous step"),
            ("l / Enter", "See links or follow one"),
            ("u / b", "Find links or continue a thought"),
            ("v", "Switch diagram and outline"),
            ("f / w", "Think in Flow or open Studio"),
            ("r / Shift + R", "Review flashcards or practice"),
        ], PLUM)
        self.group(L, 513, "Flow and Studio", [
            ("Space", "Start solo Flow or hide the note"),
            ("Ctrl + Enter", "Check or save a Flow response"),
            ("w", "Write your synthesis in Studio"),
            ("v", "Show the outline or evidence"),
            ("Space", "Hide or reveal Studio sources"),
            ("Ctrl + Enter", "Check or submit in Studio"),
        ], BLUE)
        self.group(321, 513, "Desk and review", [
            ("d", "Set the daily plan on Desk"),
            ("Space / r", "Start daily review from Desk"),
            ("t", "Type an answer from memory"),
            ("Space / Enter", "Reveal, then rate Good"),
            ("z", "Undo a rating or burial"),
            ("Esc", "End the session"),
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
        self.text(L, 722, "Review saves grades and sets due dates. Practice is ungraded and leaves due dates unchanged.",
                  LABEL, 10.5, INK, limit=R-L)
        self.finish("Press ? for shortcuts in the current view. Ctrl + K searches your library and commands.")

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
