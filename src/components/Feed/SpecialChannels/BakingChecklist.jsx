import { useEffect, useMemo, useState } from 'react';
import { Check, Plus, RotateCcw, Trash2, ChefHat, PartyPopper } from 'lucide-react';
import PageHeader from '../../Layout/PageHeader';

const RECIPES = [
  {
    id: 'choc-chip-cookies',
    name: 'Chocolate chip cookies',
    emoji: '🍪',
    serves: 24,
    ingredients: [
      { id: 'flour', qty: 280, unit: 'g', name: 'all-purpose flour' },
      { id: 'soda', qty: 1, unit: 'tsp', name: 'baking soda' },
      { id: 'salt', qty: 0.5, unit: 'tsp', name: 'fine salt' },
      { id: 'butter', qty: 170, unit: 'g', name: 'unsalted butter, melted' },
      { id: 'brown', qty: 150, unit: 'g', name: 'brown sugar' },
      { id: 'white', qty: 100, unit: 'g', name: 'white sugar' },
      { id: 'egg', qty: 1, unit: '', name: 'egg + 1 yolk' },
      { id: 'vanilla', qty: 2, unit: 'tsp', name: 'vanilla extract' },
      { id: 'chips', qty: 250, unit: 'g', name: 'chocolate chips' },
    ],
    steps: [
      'Whisk flour, baking soda and salt in a bowl.',
      'Beat melted butter with both sugars until glossy.',
      'Beat in the egg, yolk and vanilla.',
      'Fold in the dry ingredients, then the chocolate chips.',
      'Chill the dough for 30 minutes. Heat the oven to 175°C / 350°F.',
      'Scoop onto a lined tray and bake 10 to 12 minutes until the edges are golden.',
    ],
  },
  {
    id: 'vanilla-cupcakes',
    name: 'Vanilla cupcakes',
    emoji: '🧁',
    serves: 12,
    ingredients: [
      { id: 'flour', qty: 190, unit: 'g', name: 'all-purpose flour' },
      { id: 'bp', qty: 1.5, unit: 'tsp', name: 'baking powder' },
      { id: 'salt', qty: 0.25, unit: 'tsp', name: 'fine salt' },
      { id: 'butter', qty: 115, unit: 'g', name: 'unsalted butter, softened' },
      { id: 'sugar', qty: 200, unit: 'g', name: 'caster sugar' },
      { id: 'eggs', qty: 2, unit: '', name: 'eggs, room temperature' },
      { id: 'vanilla', qty: 2, unit: 'tsp', name: 'vanilla extract' },
      { id: 'milk', qty: 120, unit: 'ml', name: 'whole milk' },
      { id: 'frosting', qty: 1, unit: 'batch', name: 'buttercream frosting' },
    ],
    steps: [
      'Heat the oven to 175°C / 350°F and line a 12-cup tin.',
      'Whisk flour, baking powder and salt.',
      'Cream butter and sugar for 3 minutes until pale and fluffy.',
      'Beat in the eggs one at a time, then the vanilla.',
      'Add the dry mix and milk in alternating batches.',
      'Fill cups two-thirds full and bake 18 to 20 minutes.',
      'Cool completely before frosting.',
    ],
  },
  {
    id: 'banana-bread',
    name: 'Banana bread',
    emoji: '🍌',
    serves: 10,
    ingredients: [
      { id: 'bananas', qty: 3, unit: '', name: 'very ripe bananas' },
      { id: 'butter', qty: 75, unit: 'g', name: 'butter, melted' },
      { id: 'soda', qty: 1, unit: 'tsp', name: 'baking soda' },
      { id: 'salt', qty: 0.25, unit: 'tsp', name: 'salt' },
      { id: 'sugar', qty: 150, unit: 'g', name: 'brown sugar' },
      { id: 'egg', qty: 1, unit: '', name: 'egg, beaten' },
      { id: 'vanilla', qty: 1, unit: 'tsp', name: 'vanilla extract' },
      { id: 'flour', qty: 190, unit: 'g', name: 'all-purpose flour' },
    ],
    steps: [
      'Heat the oven to 175°C / 350°F and grease a loaf tin.',
      'Mash the bananas, then stir in the melted butter.',
      'Mix in baking soda, salt, sugar, egg and vanilla.',
      'Fold in the flour until just combined.',
      'Bake 55 to 65 minutes until a skewer comes out clean.',
    ],
  },
];

const MULTIPLIERS = [0.5, 1, 2];

function formatQty(qty) {
  if (!qty) return '';
  const rounded = Math.round(qty * 100) / 100;
  const fractions = { 0.25: '¼', 0.5: '½', 0.75: '¾' };
  const whole = Math.floor(rounded);
  const frac = Math.round((rounded - whole) * 100) / 100;
  if (fractions[frac]) return `${whole || ''}${fractions[frac]}`;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(rounded < 10 ? 1 : 0);
}

const emptyState = () => ({ recipeId: RECIPES[0].id, multiplier: 1, checked: {}, steps: {}, custom: {} });

function loadState(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...emptyState(), ...JSON.parse(raw) } : emptyState();
  } catch {
    return emptyState();
  }
}

function CheckRow({ checked, onToggle, children, onRemove }) {
  return (
    <li className="group flex items-center gap-3 border-b border-[#2F3336] px-4 last:border-b-0">
      <button type="button" onClick={onToggle} role="checkbox" aria-checked={checked} className="flex flex-1 items-center gap-3 py-3 text-left">
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 transition ${
            checked ? 'border-[#F472B6] bg-[#F472B6]' : 'border-[#71767B] group-hover:border-[#E7E9EA]'
          }`}
        >
          {checked && <Check className="h-4 w-4 text-black" strokeWidth={3} />}
        </span>
        <span className={`text-[15px] transition ${checked ? 'text-[#71767B] line-through' : 'text-[#E7E9EA]'}`}>{children}</span>
      </button>
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label="Remove item" className="rounded-full p-2 text-[#71767B] hover:bg-[#EF4444]/10 hover:text-[#EF4444]">
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </li>
  );
}

/** Interactive bake-along checklist, saved per device in localStorage. */
export default function BakingChecklist({ channel }) {
  const storageKey = `qtcrew:baking:${channel.id}`;
  const [state, setState] = useState(() => loadState(storageKey));
  const [newItem, setNewItem] = useState('');

  useEffect(() => setState(loadState(storageKey)), [storageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      /* storage full or unavailable: keep working in memory */
    }
  }, [state, storageKey]);

  const recipe = RECIPES.find((r) => r.id === state.recipeId) || RECIPES[0];
  const checked = state.checked[recipe.id] || {};
  const stepsDone = state.steps[recipe.id] || {};
  const custom = state.custom[recipe.id] || [];

  const items = useMemo(() => [...recipe.ingredients, ...custom], [recipe, custom]);
  const total = items.length + recipe.steps.length;
  const done = items.filter((i) => checked[i.id]).length + recipe.steps.filter((_, i) => stepsDone[i]).length;
  const progress = total ? Math.round((done / total) * 100) : 0;

  const update = (fn) => setState((prev) => fn(structuredClone(prev)));

  const toggleIngredient = (id) =>
    update((s) => {
      s.checked[recipe.id] = { ...(s.checked[recipe.id] || {}), [id]: !checked[id] };
      return s;
    });

  const toggleStep = (index) =>
    update((s) => {
      s.steps[recipe.id] = { ...(s.steps[recipe.id] || {}), [index]: !stepsDone[index] };
      return s;
    });

  const addCustom = (e) => {
    e.preventDefault();
    const name = newItem.trim();
    if (!name) return;
    update((s) => {
      s.custom[recipe.id] = [...(s.custom[recipe.id] || []), { id: `custom-${Date.now()}`, qty: 0, unit: '', name, custom: true }];
      return s;
    });
    setNewItem('');
  };

  const removeCustom = (id) =>
    update((s) => {
      s.custom[recipe.id] = (s.custom[recipe.id] || []).filter((i) => i.id !== id);
      delete (s.checked[recipe.id] || {})[id];
      return s;
    });

  const reset = () =>
    update((s) => {
      s.checked[recipe.id] = {};
      s.steps[recipe.id] = {};
      return s;
    });

  return (
    <div className="pb-8">
      <PageHeader
        channel={channel}
        right={
          <button type="button" onClick={reset} className="flex items-center gap-1.5 rounded-full border border-[#2F3336] px-3 py-1.5 text-sm font-semibold hover:bg-white/5">
            <RotateCcw className="h-4 w-4" /> Reset
          </button>
        }
      />

      <div className="flex gap-2 overflow-x-auto px-4 py-3 no-scrollbar">
        {RECIPES.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => update((s) => ({ ...s, recipeId: r.id }))}
            className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition ${
              r.id === recipe.id ? 'border-[#F472B6] bg-[#F472B6]/15 text-[#F472B6]' : 'border-[#2F3336] text-[#E7E9EA] hover:bg-white/5'
            }`}
          >
            {r.emoji} {r.name}
          </button>
        ))}
      </div>

      <section className="mx-4 rounded-2xl border border-[#2F3336] bg-[#161618] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ChefHat className="h-5 w-5 text-[#F472B6]" />
            <span className="font-bold">{progress === 100 ? 'Ready to enjoy!' : `${done} of ${total} done`}</span>
          </div>
          <span className="text-sm tabular-nums text-[#71767B]">{progress}%</span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#2F3336]">
          <div className="h-full rounded-full bg-gradient-to-r from-[#F472B6] to-[#1D9BF0] transition-all duration-500" style={{ width: `${progress}%` }} />
        </div>
        {progress === 100 && (
          <p className="mt-3 flex items-center gap-2 text-sm text-[#22C55E]">
            <PartyPopper className="h-4 w-4" /> Post a photo in #fan-art or #community to show the crew.
          </p>
        )}
        <div className="mt-4 flex items-center gap-2">
          <span className="text-sm text-[#71767B]">Batch size</span>
          {MULTIPLIERS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => update((s) => ({ ...s, multiplier: m }))}
              className={`rounded-full px-3 py-1 text-sm font-semibold transition ${
                state.multiplier === m ? 'bg-[#E7E9EA] text-black' : 'bg-[#1E1E1E] text-[#E7E9EA] hover:bg-[#262629]'
              }`}
            >
              {m === 0.5 ? '½×' : `${m}×`}
            </button>
          ))}
          <span className="ml-auto text-sm text-[#71767B]">Makes {Math.round(recipe.serves * state.multiplier)}</span>
        </div>
      </section>

      <h2 className="px-4 pb-2 pt-6 text-[20px] font-extrabold">Ingredients</h2>
      <ul className="mx-4 overflow-hidden rounded-2xl border border-[#2F3336]">
        {items.map((item) => (
          <CheckRow
            key={item.id}
            checked={Boolean(checked[item.id])}
            onToggle={() => toggleIngredient(item.id)}
            onRemove={item.custom ? () => removeCustom(item.id) : undefined}
          >
            {item.qty ? (
              <span className="font-semibold">
                {formatQty(item.qty * state.multiplier)}
                {item.unit ? ` ${item.unit}` : ''}{' '}
              </span>
            ) : null}
            {item.name}
          </CheckRow>
        ))}
        <li>
          <form onSubmit={addCustom} className="flex items-center gap-2 px-4 py-2">
            <input
              value={newItem}
              onChange={(e) => setNewItem(e.target.value)}
              maxLength={80}
              placeholder="Add your own item (sprinkles, nuts…)"
              className="flex-1 bg-transparent py-2 text-[15px] text-[#E7E9EA] placeholder:text-[#71767B] outline-none"
            />
            <button type="submit" disabled={!newItem.trim()} aria-label="Add item" className="rounded-full bg-[#1D9BF0] p-1.5 text-white disabled:opacity-40">
              <Plus className="h-4 w-4" />
            </button>
          </form>
        </li>
      </ul>

      <h2 className="px-4 pb-2 pt-6 text-[20px] font-extrabold">Steps</h2>
      <ol className="mx-4 overflow-hidden rounded-2xl border border-[#2F3336]">
        {recipe.steps.map((step, index) => (
          <CheckRow key={step} checked={Boolean(stepsDone[index])} onToggle={() => toggleStep(index)}>
            <span className="mr-1 font-bold text-[#F472B6]">{index + 1}.</span> {step}
          </CheckRow>
        ))}
      </ol>
      <p className="px-4 pt-4 text-xs text-[#71767B]">Your checklist is saved on this device.</p>
    </div>
  );
}
