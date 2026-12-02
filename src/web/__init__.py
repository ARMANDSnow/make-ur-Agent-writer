"""Local novel studio served by the standard-library HTTP server.

`server` handles the wire protocol and `routes` dispatches pages and APIs.
`job_params` normalizes incoming options. `job_policy` binds limits and
creation mode for the API and the background workers in `jobs`.
`templates` renders pages and `static` serves the bundled CSS and JavaScript.
"""
