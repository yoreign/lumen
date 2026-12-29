"""Register the same local typefaces in the printed guide and the workbook."""
from io import BytesIO
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont as EmbeddedFont

ROOT = Path(__file__).resolve().parents[1]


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
