# Reacticx components

These components come from [Reacticx](https://www.reacticx.com) (MIT, © 2026 rit3zh, source: https://github.com/rit3zh/reacticx).
They were copied in with the Reacticx CLI (`npx reacticx add <name>`), then converted from TypeScript to JavaScript
(types stripped with sucrase, formatted with prettier) to match this project.

| Folder | Used for |
|---|---|
| `atoms/pressable` | Spring press animation + haptics on job cards |
| `molecules/Toast` | Toast notifications (saved jobs, profile saved, copied text) |
| `molecules/Shimmer` | Skeleton loading cards on Discover |
| `molecules/number-flow` | Rolling number animations (job count, tracker stats, match score) |
| `organisms/circular-progress` | Animated match-score ring |
| `molecules/accordion` | Interview questions |
| `base/shimmer-wave-text` | Copilot "thinking" indicator |

To update one, re-run `npx reacticx add <name> --overwrite` in a scratch folder and convert it again.

---

MIT License

Copyright (c) 2026 rit3zh

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
