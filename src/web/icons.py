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
