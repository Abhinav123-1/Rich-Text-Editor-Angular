# Rich Text Editor

An Angular rich text editor package built on ProseMirror, with a demo application in this workspace.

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

The publishable package is generated in `dist/rich-text-editor`. See [the library README](./projects/rich-text-editor/README.md) for installation and usage.
