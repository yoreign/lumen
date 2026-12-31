# Writing equations in Lumen

Lumen typesets TeX in card fronts, answers, typed responses and Markdown notes. The original source stays editable, searchable and portable in backups and text exports.

| Goal | Type |
| --- | --- |
| Put math in a sentence | `The area is \(\pi r^2\).` |
| Center a formula on its own line | `\[v = \frac{\Delta x}{\Delta t}\]` |
| Use double dollars for a display equation | `$$e^{i\pi}+1=0$$` |
| Keep prices literal | `$5 per chapter or $12 for all three` |

To write a matrix, use a separate paragraph like this one. Keep the lines together without blank paragraphs.

```tex
$$
\begin{pmatrix}
a & b \\
c & d
\end{pmatrix}
$$
```

In the card editor, select TeX and choose **Equation** or press **Alt + =**. A multiline selection becomes a display equation. With no selection, type over the highlighted example. Card previews show up to six formulas per side. In notes, use the normal Markdown preview. Surround examples with backticks or use a fenced code block to show their source. Single dollar signs stay literal.

Press **T** during a review to try the answer in TeX. **Enter** reveals both the attempt and the saved answer. Compare the mathematical meaning yourself, then grade as usual. On a small screen, swipe horizontally across a wide formula. With a keyboard, use **Tab** to focus the scrolling area and arrow keys to move through it.

## Local rendering

KaTeX and its fonts ship with Lumen. The renderer loads on demand. Enable **Settings → Offline → Enable offline access** while connected and wait for the ready message before taking the browser offline. Rendering needs no remote service. Screen readers with MathML support can read the mathematical structure.

Unsupported or malformed TeX can appear as underlined source. Inspect the delimiters, braces and [KaTeX function list](https://katex.org/docs/supported.html). Use one backslash before each command when typing in Lumen. External images, hyperlink commands, HTML directives and user-defined macros are blocked. Lumen limits layout sizes, expansion, nesting and table complexity to keep imported text manageable.

Each card side or Markdown document can display up to 48 expressions with a combined limit of 12,000 characters including delimiters. An expression can contain up to 1,536 characters between its delimiters. The collapsed card browser previews up to two equations totaling 256 characters. Open the row for a fuller preview. If a matrix is too wide for the row, the preview shows its source. Open the editor or review the card to scroll through the typeset matrix. Saving and export preserve the formula text.

## KaTeX font notices

The KaTeX library is distributed under the MIT license in [THIRD-PARTY.txt](../THIRD-PARTY.txt). Its bundled fonts are distributed under the SIL Open Font License, version 1.1.

```text
Copyright (c) 2009-2010, Design Science, Inc. (<www.mathjax.org>)
Copyright (c) 2014-2018 Khan Academy (<www.khanacademy.org>),
with Reserved Font Names KaTeX_AMS, KaTeX_Caligraphic, KaTeX_Fraktur,
KaTeX_Main, KaTeX_Math, KaTeX_SansSerif, KaTeX_Script, KaTeX_Size1,
KaTeX_Size2, KaTeX_Size3, KaTeX_Size4, KaTeX_Typewriter.

-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```
