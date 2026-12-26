# Rich Text Editor

An Angular rich text editor package built on ProseMirror, with an interactive demo application in this workspace.

## Demo

Try the playground live: [https://abhinav123-1.github.io/Rich-Text-Editor-Angular/](https://abhinav123-1.github.io/Rich-Text-Editor-Angular/)

The demo showcases the full editor preset, live preset/theme/output-format controls, read-only and disabled states, validation, autosave, save/cancel actions, and the latest save payload (HTML, JSON, text, counts, and timestamp).

## Develop

Install dependencies and run the demo:

```bash
npm install
npx ng serve demo
```

## Build and test

```bash
npm run build -- rich-text-editor
npx ng build demo
npx ng test rich-text-editor --watch=false
```

Pushes to `main` deploy the demo to GitHub Pages through `.github/workflows/deploy-demo.yml`. In the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**.

The publishable package is generated in `dist/rich-text-editor`. See [the library README](./projects/rich-text-editor/README.md) for installation and usage.
