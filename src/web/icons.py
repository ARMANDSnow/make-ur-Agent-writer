"""Small, static line drawings used by the local writing desk."""

# All path data and mark colours are literals. User text is rendered outside
# the decorative SVG so controls always have a separate accessible name.
_MARK = (
    '<path fill="#b63d29" d="M4 3Q20 1 36 3L38 35Q21 39 3 37L2 7Z"/>'
    '<path fill="#fffaf0" d="M6 12Q14 12 20 19Q26 12 34 11L34 26Q26 26 20 32Q15 27 6 27Z"/>'
    '<path fill="#b63d29" d="M19 20L20 29L21 20L32 13L21 17L18 17L8 13Z"/>'
    '<path fill="#fffaf0" d="M21 16Q23 8 31 6Q28 13 21 16Z"/>'
)
BRAND = f'<svg class="brand-mark" width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">{_MARK}</svg>'
FAVICON = (
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E"
    + _MARK.replace('"', "'").replace("#", "%23").replace("<", "%3C").replace(">", "%3E")
    + "%3C/svg%3E"
)

# The four impressions of the same corner keep their stroke width as the
# frontispiece changes shape. The connecting rules are drawn in CSS.
PRINT_CORNER = """
<svg viewBox="0 0 56 56" width="56" height="56" fill="none" aria-hidden="true">
  <path stroke="currentColor" d="M.5 56V.5H56M7.5 39V21A13.5 13.5 0 0 0 21 7.5H39"/>
  <path fill="currentColor" d="m7.5 3 1.4 3.1L12 7.5 8.9 9l-1.4 3L6 9 3 7.5l3-1.4Z"/>
  <circle fill="currentColor" cx="43" cy="7.5" r="1.2"/>
  <circle fill="currentColor" cx="7.5" cy="43" r="1.2"/>
</svg>"""

# A quiet tailpiece for the unused space between navigation and the shelf.
RIVER = """
<svg class="sidebar-print" viewBox="0 0 240 104" width="240" height="104"
     aria-hidden="true" preserveAspectRatio="xMidYMax meet">
  <circle cx="154" cy="32" r="15" fill="#d6855f"/>
  <path fill="#f4f1e8" d="m130 29 38 1-19 1 36 1-28 1h-27Zm16 8h28v1z"/>
  <path fill="#bdc9be" d="M10 61 40 49l8 3 13-5 6 1 29-16 8 5 3-1 12 9 6-3 17 6 11-7
    8 3 21-11 5 3 6-1 20 16 17 7-69 1-32-4-28 6Z"/>
  <path fill="#96ada5" d="m14 64 18-9 10-1 26-18 6 1 6 6 7 2 15 9 9-3 10 5 36 5-44-1
    -26 4Zm114-5 23-4 8-5 4 1 17-12 7 1 13-9 18 13 17 4-8 8-29 1-24 4Z"/>
  <path fill="#738f88" d="m10 69 21-7 9-7 8 1 6-5 8 3 12-6 9 8 25 7-27 2 12 2-54 1Zm155-5
    28-11 4-5 14-4 8 5 15 3-8 6-22 2 8 1Z"/>
  <path fill="#f4f1e8" d="m12 62 56-1-28 3 69-1-35 4-28 1Zm111-6 61-1-27 3 42-1-29 4-30 1Z"/>
  <path fill="#415f5e" d="m1 74 22-7 6-6 9-2 9 7 16 2 17 6-31 2Zm180-3 27-9 19-2-11 4 21 1Z"/>
  <g stroke="#536f6c" stroke-linecap="round" stroke-width="1.15" fill="none">
    <path d="m45 66 2-8 2 9m-12-3 2-11 2 12m12 3 1.5-5 2 5m154-6 2-7 1 6m5 1 2-9 1 7"/>
    <path d="M90 18q5 0 7 4 1-5 8-7m4 11q4-1 6 2 1-3 5-4M75 26q3 0 4 2 1-2 4-3"/>
  </g>
  <path fill="#304c4d" d="M117 79q18 4 44-1l-7 5h-30Zm9-2 6-6h11l5 6Z"/>
  <path fill="#c25c3f" d="m149 76 1-9 3 4v5Z"/>
  <path stroke="#476460" d="m152 73 11 13m-14-18 3-2 3 2Z"/>
  <path fill="#8a9b8d" d="M8 78h67l-32 1Zm68-8h41l-20 1Zm11 13h25l-17 1Zm23 3h46l-25 1Zm31 5h28l-15 1Zm28-11h31l-17 1Zm4-5h51l-36 1ZM50 88h36l-21 1Z"/>
</svg>"""

_STROKES = {
    "home": "m3 10 9-7 9 7v10h-6v-7H9v7H3Z",
    "menu": "M3 5h18M3 12h13M3 19h18",
    "list": "M3 5h1m4 0h13M3 12h1m4 0h13M3 19h1m4 0h13",
    "more": "M4 12h.8m6.8 0h.8m6.8 0h.8",
    "close": "M5 5l14 14M5 19 19 5",
    "plus": "M12 4v16M4 12h16",
    "refresh": "M20 10a8 8 0 0 0-14-4L4 8m0-5v5h5m-5 6a8 8 0 0 0 14 4l2-2m0 5v-5h-5",
    "arrow": "M3 12h17m-6-6 6 6-6 6",
    "shuffle": "M3 7h2q3 0 6 5t6 5h4m-3-3 3 3-3 3M3 17h2q2 0 4-3m5-5q1-2 3-2h4m-3-3 3 3-3 3",
    "trash": "M3 6h18M9 6V3h6v3M5 6l1.5 15h11L19 6M10 10v7m4-7v7",
    "settings": "m10 3 .4-1h3.2l.8 2.5 2.3 1.3 2.6-.5 1.6 2.9-1.8 2v3.4l1.8 2.1-1.6 2.9-2.6-.5-2.3 1.3-.8 2.6h-3.2l-.8-2.6-2.3-1.3-2.6.5-1.6-2.9 1.8-2.1v-3.4l-1.8-2 1.6-2.9 2.6.5 2.3-1.3.4-1.5ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z",
    "overview": "M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z",
    "continuation": "M3 18c3-9 8-13 16-15l2 .5c-1 7-3 14-14 14M3 21l12-12m-5 5h6m-3-3V7",
    "workbench": "M12 4H4v16h16v-8M9 15l1-4L19 2l3 3-9 9-4 1Zm8-11 3 3",
    "continue": "m3 5 9 7-9 7V5Zm10 0 9 7-9 7Z",
    "plan": "M3 3h6v6H3ZM15 15h6v6h-6ZM9 6h9v5M6 9v9h5M15 8l3 3 3-3",
    "chapters": "M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15",
    "folio": (
        "M4 3.5q5 0 8 3 3-3 8-3V16q-5 0-8 3-3-3-8-3ZM12 6.5V19"
        "M1.5 6.5V19Q7 18 12 21q5-3 10.5-2V6.5M15 4.5V11l1.5-1.5L18 11V4"
    ),
    "brush": (
        "M8 13Q11 8 20 2c1.3-.9 3 .7 2 2Q16 13 11 16ZM10 10.5l3.5 3.5"
        "M8 13q-3 0-3.5 3.5T1.5 21Q10 22 11 16M5 21q3-1 3.5-4"
    ),
    "search": "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5",
    "reviews": "M7 4H4v17h16V4h-3M8 2h8v5H8Zm0 12 3 3 5-6",
    "insights": "M4 3v17h17M8 15v-4m5 4V5m5 10V8",
    "jobs": "M3 10a9 9 0 1 1 2 8M3 5v5h5m4-3v5l4 2",
    "library": "M3 4h4v16H3Zm7 0h3v16h-3ZM15 6l3-1 4 14-3 1Z",
    "upload": "M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6",
    "bookmark": "M6 3h12v18l-6-4-6 4Z",
}


def icon(name: str) -> str:
    return (
        '<svg class="icon" viewBox="0 0 24 24" width="20" height="20" '
        'fill="none" stroke="currentColor" stroke-width="1.7" '
        'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
        f'<path d="{_STROKES[name]}"/></svg>'
    )
