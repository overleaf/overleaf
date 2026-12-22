# draw.io module

Opens `.drawio` and `.dio` files in an embedded [draw.io](https://www.drawio.com)
editor inside the project page, saves changes automatically, and exports a
cropped vector PDF next to the diagram for use with `\includegraphics`.

The module is off until `OVERLEAF_DRAWIO_URL` is set.

## Configuration

| Variable                     | Purpose                                                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------ |
| `OVERLEAF_DRAWIO_URL`        | Address of the draw.io editor, as seen by the browser. Enables the module.                 |
| `OVERLEAF_DRAWIO_EXPORT_URL` | Address of the draw.io export service, as seen by the web service. Enables **Export PDF**. |

### Editor

Either use the public instance, `https://embed.diagrams.net`
(`app.diagrams.net` refuses to be controlled by other sites), or host it:

    docker run -d -p 8080:8080 jgraph/drawio

- Diagrams are edited in the browser, but the public instance serves the code
  that handles them. Host the editor if that is not acceptable.
- Give the editor its own origin (host or port). On the origin of Overleaf, its
  code would have access to the user's session.
- If Overleaf uses HTTPS, the editor must too.
- Query parameters in the address are passed on, for example
  `https://drawio.example.com/?ui=min`.

### PDF export

draw.io cannot create a PDF file in the browser. It needs its export service,
[draw-image-export2](https://github.com/jgraph/draw-image-export2), which prints
the diagram with headless Chrome:

    git clone https://github.com/jgraph/draw-image-export2
    cd draw-image-export2 && npm install
    PORT=8000 DRAWIO_BASE_URL=https://drawio.example.com npm start

Then set `OVERLEAF_DRAWIO_EXPORT_URL=http://<host>:8000/export`.

- The ready-made image, `jgraph/export-server`, has reached end of life
  according to the [docker-drawio](https://github.com/jgraph/docker-drawio)
  README. Build from source instead.
- The service has no authentication and loads images that a diagram refers to.
  Make it reachable from the web service only, and keep it away from internal
  services that a diagram should not be able to read.
- Without `DRAWIO_BASE_URL` it loads the renderer from `viewer.diagrams.net`.
- Fonts must be installed where the service runs.

`fig.drawio` is exported to `fig.pdf` in the same folder, replacing a file of
that name. Each diagram page becomes a PDF page:
`\includegraphics[page=2]{fig.pdf}`.

## How it works

- The editor runs in an iframe and exchanges messages with
  `drawio-file-view.tsx`, using draw.io's
  [embed mode](https://www.drawio.com/doc/faq/embed-mode).
- Saves go through the normal upload endpoint, 2 seconds after the last change
  and at least every 15 seconds. Each save is a version in the project history.
- An upload gives the file a new id, which would close the file view. See
  `file-replacement.ts` in the file tree for how the view is kept open.

## Limitations

- Editing is not collaborative. An open diagram follows the changes of others,
  but if two people change it within the same few seconds, the second is asked
  which version to keep. There is no merge, and no check on the server: when two
  saves arrive at the same moment, the last one wins and the other version is in
  the project history.
- Diagrams linked from other projects or URLs are read-only.
- **New file** creates text files. Use **draw.io diagram** in the same dialog, or
  upload. A `.drawio` file that is stored as text opens as XML.
