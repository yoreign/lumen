#!/usr/bin/env python3
"""Rebuild the Lumen field guide offline.

Run npm ci once for the project's licensed fonts. Python needs ReportLab,
Pillow (WebP), fontTools and Brotli. In this workspace these are installed
for /usr/bin/python3. To generate the PDF from the repository root, run

    /usr/bin/python3 scripts/field-guide.py

On another system, install the Python dependencies in a virtual environment
with "python -m pip install reportlab Pillow fonttools Brotli" and run this
file with that interpreter. No network access is needed for generation.
"""

import os
import re
from io import BytesIO
from math import atan2, cos, pi, sin
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image
from reportlab import rl_config
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont as EmbeddedFont
from reportlab.pdfgen.canvas import Canvas


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "output/pdf/lake-feedback.pdf"
TITLE = "Why ice changes a lake"
SERIES = "Lumen Field Guide"
AUTHOR = "Lumen Editions"
WIDTH, HEIGHT = 504, 700
LEFT, RIGHT = 40, WIDTH - 40
COLUMN = RIGHT - LEFT

PAPER = "#FCF8EF"
INK = "#163A36"
MUTED = "#4B6863"
HAIR = "#B8CBC1"
OCEAN = "#08665D"
DEEP = "#08514D"
PALE = "#E1EFE9"
ICE = "#B9DFDC"
WHITE = "#FFFFFF"
RUST = "#B3411D"
SUN = "#E35B2B"

BODY = "FieldText"
DISPLAY = "FieldDisplay"
SANS = "FieldSans"
LABEL = "FieldLabel"

# Deliberately hypothetical values. The diagram uses the same arithmetic as the text.
SUNLIGHT = 200
ICE_ALBEDO, WATER_ALBEDO = 0.70, 0.10


def absorbed(incoming, albedo):
    return incoming - round(incoming * albedo)


FROZEN = absorbed(SUNLIGHT, ICE_ALBEDO)
OPEN = absorbed(SUNLIGHT, WATER_ALBEDO)
DIFFERENCE = OPEN - FROZEN
MEAN = (3 * FROZEN + OPEN) // 4


def install_font(alias, family, weight, optical_size):
    # ReportLab needs a static TrueType instance. Assign a distinct PS name to
    # each weight so a PDF reader never substitutes the body face for a title.
    path = ROOT / "node_modules/@fontsource-variable" / family / "files"
    variable = TTFont(path / f"{family}-latin-standard-normal.woff2", recalcTimestamp=False)
    font = instantiateVariableFont(variable, {"wght": weight, "opsz": optical_size})
    for record in font["name"].names:
        if record.nameID in (1, 4, 6):
            record.string = alias.encode(record.getEncoding())
    font.flavor = None
    data = BytesIO()
    font.save(data)
    data.seek(0)
    pdfmetrics.registerFont(EmbeddedFont(alias, data))


def cover_art():
    # Keep the original aspect ratio and pixels. Only change the container
    # because WebP is not an image encoding that PDF viewers accept directly.
    data = BytesIO()
    with Image.open(ROOT / "public/valley.webp") as picture:
        assert picture.width == 3 * picture.height
        picture.convert("RGB").save(data, format="JPEG", quality=85, optimize=True)
    data.seek(0)
    return ImageReader(data)


class Guide:
    """Use top-down design coordinates and emit selectable text in reading order."""

    def __init__(self):
        self.pdf = Canvas(
            str(OUTPUT), pagesize=(WIDTH, HEIGHT), lang="en",
            initialFontName=BODY, pageCompression=1, invariant=1,
        )
        self.pdf.setTitle(f"{SERIES} · {TITLE}")
        self.pdf.setAuthor(AUTHOR)
        self.pdf.setCreator(AUTHOR)
        self.pdf.setSubject("Living Systems companion on lake ice, albedo and reinforcing feedback")
        self.pdf.setKeywords("lake ice, albedo, feedback loops, sunlight, energy balance")
        self.number = 0

    def text(self, x, y, value, font=BODY, size=14, color=INK, align="left"):
        width = pdfmetrics.stringWidth(value, font, size)
        x -= {"left": 0, "right": width, "center": width / 2}[align]
        if x < 0 or x + width > WIDTH or y < size or y > HEIGHT:
            raise ValueError(f"Text outside page {self.number}: {value}")
        self.pdf.setFillColor(HexColor(color))
        self.pdf.setFont(font, size)
        self.pdf.drawString(x, HEIGHT - y, value)

    def paragraph(self, y, value, *, x=LEFT, width=COLUMN, size=14, leading=20,
                  font=BODY, color=INK, lines=None):
        # Keep numbers and units together without inserting special characters
        # into the text layer. The PDF reader searches the original words.
        rows = []
        for word in re.findall(r"\d+ W/m²\S*|\S+", value):
            if not rows or pdfmetrics.stringWidth(f"{rows[-1]} {word}", font, size) > width:
                rows.append(word)
            else:
                rows[-1] += f" {word}"
        if len(rows) > 1 and len(rows[-1]) < 13:
            start, _, end = rows[-2].rpartition(" ")
            if (
                start
                and not end.startswith("W/m²")
                and pdfmetrics.stringWidth(f"{end} {rows[-1]}", font, size) <= width
            ):
                rows[-2], rows[-1] = start, f"{end} {rows[-1]}"
        if lines and len(rows) > lines:
            raise ValueError(f"Page {self.number} exceeds {lines} lines: {rows}")
        for i, row in enumerate(rows):
            self.text(x, y + i * leading, row, font, size, color)
        return y + (len(rows) - 1) * leading

    def rect(self, x, y, w, h, color):
        self.pdf.setFillColor(HexColor(color))
        self.pdf.rect(x, HEIGHT - y - h, w, h, stroke=0, fill=1)

    def disc(self, x, y, r, color):
        self.pdf.setFillColor(HexColor(color))
        self.pdf.circle(x, HEIGHT - y, r, stroke=0, fill=1)

    def line(self, x, y, end_x, end_y, color=HAIR, thickness=0.7):
        self.pdf.setLineWidth(thickness)
        self.pdf.setStrokeColor(HexColor(color))
        self.pdf.line(x, HEIGHT - y, end_x, HEIGHT - end_y)

    def polygon(self, points, color):
        path = self.pdf.beginPath()
        path.moveTo(points[0][0], HEIGHT - points[0][1])
        for x, y in points[1:]:
            path.lineTo(x, HEIGHT - y)
        path.close()
        self.pdf.setFillColor(HexColor(color))
        self.pdf.drawPath(path, fill=1, stroke=0)

    def arrow(self, x, y, end_x, end_y, color, thickness=1.5, tip=5):
        angle = atan2(end_y - y, end_x - x)
        self.line(x, y, end_x - 0.6 * tip * cos(angle), end_y - 0.6 * tip * sin(angle),
                  color, thickness)
        self.polygon([(end_x, end_y)] + [
            (end_x - tip * cos(angle + a), end_y - tip * sin(angle + a))
            for a in (-0.55, 0.55)
        ], color)

    def rays(self, x, y, inner, outer, thickness, color):
        for i in range(16):
            angle = i * pi / 8
            c, s = cos(angle), sin(angle)
            self.line(x + c * inner, y + s * inner, x + c * outer, y + s * outer, color, thickness)

    def start(self, chapter, section, title=""):
        self.number += 1
        target = f"page-{self.number}"
        self.pdf.bookmarkPage(target)
        self.pdf.addOutlineEntry(chapter, target)
        self.rect(0, 0, WIDTH, HEIGHT, PAPER)
        self.rays(49, 36, 2.6, 9.2, 1.4, SUN)
        self.text(65, 40, SERIES, LABEL, 11.7)
        self.text(RIGHT, 39, section.upper(), LABEL, 9, RUST, "right")
        self.line(LEFT, 57, RIGHT, 57)
        if title:
            self.text(LEFT - 1, 111, title, DISPLAY, 35)

    def end(self):
        self.line(LEFT, 647, RIGHT, 647)
        self.text(LEFT, 672, AUTHOR if self.number == 1 else TITLE, SANS, 9.5, MUTED)
        self.text(RIGHT, 672, f"{self.number:02d} / 06", LABEL, 9.5, OCEAN, "right")
        self.pdf.showPage()

    def cover(self):
        self.start(TITLE, "Living Systems")
        self.text(LEFT - 2, 130, "Why ice", DISPLAY, 64)
        self.text(LEFT - 2, 194, "changes a lake", DISPLAY, 64)
        self.pdf.drawImage(cover_art(), 0, HEIGHT - 224 - WIDTH / 3, WIDTH, WIDTH / 3)
        self.text(LEFT, 432, "A QUESTION FROM THE SHORE", LABEL, 10, RUST)
        self.paragraph(
            468, "Imagine a ribbon of dark water opening along the edge of a snowy lake. "
            "Both water and ice receive the same noon sun. Could that first ribbon of water "
            "help the next one open?",
            size=18, leading=24, lines=5,
        )
        self.line(LEFT, 586, LEFT + 28, 586, SUN, 2.2)
        self.paragraph(
            608, "Make a prediction. Draw one arrow from a change in the ice to a change "
            "in the water. Then try to draw an arrow back.",
            font=SANS, size=11.8, leading=17, color=MUTED, lines=2,
        )
        self.end()

    def ice_edge(self):
        """A lake cross-section beside an ordered causal loop."""
        self.rect(LEFT, 234, COLUMN, 215, PALE)
        self.rect(LEFT, 234, 181, 215, "#CDE7DF")
        self.disc(177, 277, 19, SUN)
        self.rays(177, 277, 23, 28, 1, RUST)

        # Layered shore, open water, ice slab and a drifting snow cap.
        self.polygon([(40, 317), (58, 292), (78, 303), (106, 279), (134, 307),
                      (145, 300), (188, 321), (221, 303), (221, 353), (40, 353)], "#86B9AD")
        self.polygon([(40, 325), (61, 304), (92, 324), (112, 315), (152, 332),
                      (174, 317), (196, 324), (221, 311), (221, 355), (40, 355)], "#397F73")
        self.rect(40, 339, 181, 110, DEEP)
        self.rect(40, 339, 181, 7, OCEAN)
        self.polygon([(40, 337), (132, 337), (124, 369), (109, 373),
                      (99, 384), (70, 377), (40, 387)], "#8FC9C8")
        self.polygon([(40, 333), (132, 334), (119, 358), (90, 365),
                      (72, 353), (40, 361)], ICE)
        self.polygon([(40, 330), (72, 327), (99, 330), (116, 328),
                      (132, 333), (132, 340), (40, 340)], WHITE)
        for x, y, length in [(144, 352, 30), (182, 359, 23), (156, 367, 26),
                             (194, 373, 15), (55, 400, 20), (112, 393, 18)]:
            self.line(x, y, x + length, y, "#78BBB0", 1.25)
        self.text(53, 260, "Snow-covered", LABEL, 10.3)
        self.text(53, 273, "ice", LABEL, 10.3)
        self.line(60, 280, 60, 332, INK, 0.95)
        self.disc(60, 332, 2.2, INK)
        self.disc(184, 382, 2.4, WHITE)
        self.line(184, 382, 184, 411, WHITE, 0.9)
        self.text(207, 428, "Open water", LABEL, 10.5, WHITE, "right")

        stages = ["More open water", "Less light reflected", "More energy absorbed", "More ice can melt"]
        for i, label in enumerate(stages):
            y = 265 + i * 51
            self.disc(246, y, 10, DEEP)
            self.text(246, y + 3.7, str(i + 1), LABEL, 10.6, WHITE, "center")
            self.text(265, y + 4.2, label, LABEL, 12.5)
            if i < 3:
                self.arrow(246, y + 15, 246, y + 36, OCEAN, 1.6, 6.8)
        path = self.pdf.beginPath()
        path.moveTo(388, HEIGHT - 418)
        path.lineTo(425, HEIGHT - 418)
        path.curveTo(440, HEIGHT - 418, 445, HEIGHT - 411, 445, HEIGHT - 398)
        path.lineTo(445, HEIGHT - 285)
        path.curveTo(445, HEIGHT - 272, 440, HEIGHT - 265, 425, HEIGHT - 265)
        self.pdf.setLineWidth(2)
        self.pdf.setStrokeColor(HexColor(SUN))
        self.pdf.drawPath(path)
        self.arrow(425, 265, 384, 265, SUN, 2, 9)

    def loop(self):
        self.start("The feedback loop", "Mechanism", "The loop at the ice edge")
        self.text(LEFT, 145, "Albedo is the fraction of sunlight a surface reflects.", BODY, 15)
        self.paragraph(
            168, "Under a high sun, open water usually reflects less light than "
            "snow-covered ice and absorbs more energy.", lines=2,
        )
        self.text(LEFT, 220, "FIG. 1    REINFORCING FEEDBACK", LABEL, 9.5, RUST)
        self.ice_edge()
        self.paragraph(
            473, "Follow the orange arrow. As ice melts, the patch of open water grows.",
            font=SANS, size=11, color=MUTED, lines=1,
        )
        self.text(LEFT, 520, "What closes the loop?", DISPLAY, 24)
        self.paragraph(
            549, "A warm wind might open the first gap. The sun can then warm "
            "the exposed water, which carries heat to the ice edge. As that heat "
            "melts more ice, the gap widens again.", lines=3,
        )
        self.paragraph(
            618, "Reinforcing feedback amplifies the initial change.",
            color=OCEAN, lines=1,
        )
        self.end()

    def energy_bar(self, y, surface, albedo):
        kept = absorbed(SUNLIGHT, albedo)
        reflected = SUNLIGHT - kept
        split = COLUMN * reflected / SUNLIGHT
        self.text(LEFT, y, surface, LABEL, 12)
        self.text(RIGHT, y, f"{albedo:.2f} × {SUNLIGHT} = {reflected} reflected", SANS, 11, MUTED, "right")
        self.rect(LEFT, y + 12, split, 35, RUST)
        self.rect(LEFT + split, y + 12, COLUMN - split, 35, OCEAN)
        for x, value in ((LEFT + split / 2, reflected), (LEFT + (split + COLUMN) / 2, kept)):
            self.text(x, y + 35, str(value), LABEL, 15, WHITE, "center")

    def watts(self):
        self.start("Worked example", "Worked example", "Where do the watts go?")
        self.paragraph(
            145, "Suppose each square metre receives 200 watts of sunlight. Use an "
            "albedo of 0.70 for snowy ice and 0.10 for open water. These values are "
            "hypothetical.", lines=3,
        )
        self.text(LEFT, 219, "FIG. 2    SOLAR POWER PER SQUARE METRE", LABEL, 9.5, RUST)
        self.text(RIGHT, 219, "W/m²", LABEL, 10, MUTED, "right")
        self.line(LEFT, 231, RIGHT, 231)
        for x, color, word in [(LEFT, RUST, "Reflected"), (LEFT + 96, OCEAN, "Absorbed")]:
            self.rect(x, 245, 10, 10, color)
            self.text(x + 16, 254, word, SANS, 11)
        self.energy_bar(285, "Snow-covered ice", ICE_ALBEDO)
        self.energy_bar(356, "Open water", WATER_ALBEDO)
        self.line(LEFT, 422, RIGHT, 422)
        self.paragraph(
            450, "Multiply the incoming power by albedo to find the reflected share. "
            "Subtract that share from 200 to find what the lake absorbs.", lines=3,
        )
        self.text(LEFT, 538, f"{OPEN} - {FROZEN} = {DIFFERENCE} W/m²", DISPLAY, 31, OCEAN)
        self.paragraph(
            567, "Each square metre that changes from snowy ice to open water "
            "absorbs an extra 120 watts under this sun.", lines=2,
        )
        self.paragraph(
            613, "Here the lake includes ice, water and the lake bed. We assume they "
            "absorb all the sunlight that does not return to the sky.",
            font=SANS, size=10.7, leading=15, color=MUTED, lines=2,
        )
        self.end()

    def lake(self):
        self.start("A whole lake and the limits of the model", "Scale and limits", "From a patch to a lake")
        self.paragraph(
            145, "Divide the lake into four equal areas. One opens up. The other "
            "three stay frozen. Keep the same sunlight and albedos.", lines=2,
        )
        self.text(LEFT, 203, "FIG. 3    ABSORBED POWER IN FOUR EQUAL AREAS", LABEL, 9.5, RUST)
        self.text(RIGHT, 203, "W/m²", LABEL, 10, MUTED, "right")
        tile = COLUMN / 4
        for i in range(4):
            x = LEFT + i * tile
            mid = x + tile / 2
            water = i == 3
            self.rect(x, 217, tile, 92, OCEAN if water else "#D9ECE8")
            color = WHITE if water else DEEP
            if i:
                self.line(x, 217, x, 309, PAPER, 2)
            self.text(mid, 253, str(OPEN if water else FROZEN), DISPLAY, 28, color, "center")
            self.text(mid, 272, "Water" if water else "Ice", LABEL, 11, color, "center")
            if water:
                for j in range(3):
                    self.line(mid - 20 + j * 3, 285 + j * 4, mid + 13 + j * 3,
                              285 + j * 4, "#89C5BB", 1)
            else:
                for j in range(5):
                    self.line(mid - 17 + j * 7, 293, mid - 12 + j * 7, 285, "#7EB0AA", 1)
        self.text(WIDTH / 2, 351, f"({FROZEN} + {FROZEN} + {FROZEN} + {OPEN}) ÷ 4 = {MEAN} W/m²",
                  DISPLAY, 24, OCEAN, "center")
        self.paragraph(
            385, "The lake now absorbs an average of 90 W/m². That is 30 W/m² "
            "more than when ice covered it all. Only a quarter of the surface changed.",
            lines=3,
        )
        self.line(LEFT, 451, RIGHT, 451)
        self.text(LEFT, 488, "Where will the ice edge be tomorrow?", DISPLAY, 23)
        self.paragraph(
            517, "A watt is one joule per second. To find the energy absorbed "
            "over a day, we need to track how the rate changes as clouds pass "
            "and the sun sets.",
            lines=3,
        )
        self.paragraph(
            585, "Some energy warms deeper water. Evaporation carries heat away. "
            "To predict the melt, we need to know how much heat reaches the ice "
            "and how long it flows.", lines=3,
        )
        self.end()

    def prompt(self, i, heading, body):
        top = 184 + (i - 1) * 91
        self.line(LEFT, top, RIGHT, top)
        self.text(LEFT, top + 30, f"{i:02d}", DISPLAY, 23, RUST)
        self.text(LEFT + 46, top + 24, heading, LABEL, 13.1)
        self.paragraph(top + 44, body, x=LEFT + 46, width=COLUMN - 46, size=13.25,
                       leading=17.6, lines=3)

    def questions(self):
        self.start("Retrieval and transfer questions", "Field questions", "Draw it from memory")
        self.paragraph(
            143, "Try the questions without looking back. Mark the answer you feel "
            "least sure about. Check your reasoning on the next page.", lines=2,
        )
        self.prompt(1, "Trace the loop",
                    "Start with a wider patch of open water. Draw the four steps. "
                    "Which arrow turns the sequence into a feedback loop?")
        self.prompt(2, "Dim the light",
                    "Clouds cut the sunlight to 100 W/m². Ice reflects 70% and "
                    "water reflects 10%. How much more solar power does open water "
                    "absorb per square metre?")
        self.prompt(3, "Change the area",
                    "Now half the lake is open. Ice absorbs 60 W/m² and water "
                    "absorbs 180 W/m². What is the new average? How much has it "
                    "risen since the lake was all ice?")
        self.prompt(4, "Look after sunset",
                    "A friend sees the ice retreat at night and credits the water’s "
                    "low albedo. What delay could make that explanation plausible?")
        self.prompt(5, "Move to land",
                    "Dark soil appears in a snowfield. A nearby roof gets a coat "
                    "of white paint. Which change could reinforce itself through "
                    "melting? What would you look for?")
        self.end()

    def answer(self, i, title, body):
        top = 131 + (i - 1) * 78
        self.disc(LEFT + 10, top + 8, 10, OCEAN)
        self.text(LEFT + 10, top + 11.6, str(i), LABEL, 10.5, WHITE, "center")
        self.text(LEFT + 33, top + 12, title, LABEL, 12.5)
        self.paragraph(top + 32, body, x=LEFT + 33, width=COLUMN - 33,
                       size=12.8, leading=16.2, lines=3)

    def answers(self):
        self.start("Answer key and further reading", "Answer key", "Check your reasoning")
        self.answer(1, "The return arrow",
                    "Open water reflects less light. The lake absorbs more energy "
                    "and can melt more ice. The last arrow leads back to a wider "
                    "patch of open water.")
        self.answer(2, "An extra 60 W/m²",
                    "Ice absorbs 100 - 70 = 30 W/m². Water absorbs 100 - 10 = 90 W/m². "
                    "The gap is 90 - 30 = 60 W/m². Halving the sunlight halves "
                    "the gap when both albedos stay fixed.")
        self.answer(3, "An average of 120 W/m²",
                    "The two areas are equal, so each gets half the weight. "
                    "The mean is (60 + 180) ÷ 2 = 120 W/m². That is 60 W/m² "
                    "above the original 60 W/m².")
        self.answer(4, "Heat can arrive later",
                    "In darkness, a lower albedo adds no solar energy. Water can "
                    "warm in daylight and transfer heat to the ice hours later. "
                    "Other heat sources could also explain the observation.")
        self.answer(5, "Follow the edge of the snow",
                    "Sunlit soil can warm nearby snow. Look for melting that "
                    "exposes more dark soil. The painted roof reflects more light, "
                    "but that reflection does nothing to spread the paint.")
        self.line(LEFT, 527, RIGHT, 527)
        self.text(LEFT, 550, "FURTHER READING", LABEL, 9.5, RUST)
        self.paragraph(
            572, "Matti Leppäranta (2015). Freezing of Lakes and the Evolution of their "
            "Ice Cover. Springer. DOI 10.1007/978-3-642-29081-7",
            font=SANS, size=10.4, leading=14, color=MUTED, lines=2,
        )
        self.paragraph(
            610, "Forster et al. (2021). IPCC Sixth Assessment Report, Working Group I, "
            "chapter 7, section 7.4.2.3, Surface-albedo Feedback. DOI 10.1017/9781009157896.009",
            font=SANS, size=10.4, leading=14, color=MUTED, lines=2,
        )
        self.end()


def main():
    # Reproducible first-edition date in UTC. Respect release tooling overrides.
    os.environ.setdefault("SOURCE_DATE_EPOCH", "1798502400")  # 29 December 2026
    rl_config.useA85 = 0  # PDF supports the JPEG stream without base85 expansion.
    OUTPUT.parent.mkdir(exist_ok=True, parents=True)
    install_font(BODY, "source-serif-4", 420, 14)
    install_font(DISPLAY, "source-serif-4", 560, 45)
    install_font(SANS, "inter", 470, 14)
    install_font(LABEL, "inter", 655, 18)
    guide = Guide()
    guide.cover()
    guide.loop()
    guide.watts()
    guide.lake()
    guide.questions()
    guide.answers()
    guide.pdf.save()
    print(f"{OUTPUT} · {guide.number} pages · {OUTPUT.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
