# Seasonal pixel tree

A 160×132 pixel-art tree that lives through the four seasons. Plain HTML and JavaScript on one canvas: no libraries, no build step.

**[Live demo](https://amruthakuduva-byte.github.io/seasonal-pixel-tree/)**

- **Spring:** pink blossoms and 2–3 butterflies
- **Summer:** green leaves and a visiting bird
- **Autumn:** orange and red leaves and a squirrel that climbs the trunk
- **Winter:** snowy branches and Christmas lights that hang themselves

Hover the tree for seasonal extras, click it to shake leaves loose. They pile up on the grass. Switching seasons, the old colour falls away from the crown's edge and the new one grows from the middle.

## Where things are

| Effect | Code |
|---|---|
| Season change, edge to middle | `seasonal-tree.js`, search `edge first, then inward` |
| Lights drawing themselves in | `seasonal-tree.js`, search `const reach` |
| Bulb glow | `seasonal-tree.js`, search `soft halo` |
| Visitor sprites | `seasonal-tree.js`, search `const SPR` |
| Leaves piling on the grass | `seasonal-tree.js`, search `piles[x].push` |
| Frosted glass tabs | `index.html`, search `frosted glass` |

## Run it

ES modules need a local server:

```bash
python3 -m http.server 3000
```

Then open http://localhost:3000. `?season=winter` picks the starting season.

## Use it in your page

```js
import { mountSeasonalTree } from './seasonal-tree.js';
const tree = mountSeasonalTree(document.querySelector('#tree'), { season: 'spring' });
tree.setSeason('winter');
```

## Licence

MIT. Use it, remix it, put it in your own work. A credit or a tag on X is always nice.
