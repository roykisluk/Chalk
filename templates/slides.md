---
chalk: slides
title: Talk title
author: Your Name
date: 20.12.2026
---

# Introduction

## Motivation
 
- `#` heading → a section divider page (like "Introduction" before this slide)
- `##` heading → a new slide with this title
- Bullets, **bold**, *italic* work as usual

. . .

- A line with only `. . .` → a pause: what follows appears on the next click

## Research question

> [!note] Question
> A `> [!note]` callout becomes a beamer block with this title.

> [!example] Example
> `> [!example]` → a green example block.

> [!warning] Caveat
> `> [!warning]` → a red alert block.

----

A line of four dashes `----` starts a slide **with no title** — good for a big quote or one figure.

# Model

## Setup

Inline math $u(c) = \log c$ and display math (never numbered on slides):

$$
\max_{c_1, c_2} \; u(c_1) + \beta u(c_2) \quad \text{s.t.} \quad c_1 + \frac{c_2}{1+r} = w
$$

## Derivation

Chalk's derivations (Enter at the end of a `$$` block) come out lined up at `=`:

$$
\begin{aligned}
u'(c_1) &= \beta (1+r) u'(c_2) \\
\frac{1}{c_1} &= \frac{\beta (1+r)}{c_2}
\end{aligned}
$$

# Results

## A figure

Paste a screenshot here (Cmd+V) or embed an Excalidraw drawing with `![[drawing]]`. It is scaled to fit the slide.

## A table

| Variable | Mean | SD   |
| -------- | ---- | ---- |
| Income   | 4.2  | 1.1  |
| Hours    | 38.5 | 6.3  |

## Conclusion

- One-line takeaway
- Next step

----

*Export PDF* writes a folder `<note> slides/` with the `.tex` (plain beamer) and the PDF. Restyle the `.tex` later; Chalk never overwrites a `.tex` you edited.
