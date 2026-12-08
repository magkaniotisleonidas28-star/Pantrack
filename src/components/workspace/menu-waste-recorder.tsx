'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRequestScope } from '@/hooks/use-request-scope';
import { useBrowserReady } from '@/hooks/use-browser-ready';
import { recoverMenuWaste } from '@/lib/waste-browser-recovery';
import { Star, CheckCircle2, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from '@/components/ui/alert-dialog';
import { WASTE_REASONS } from '@/lib/waste-contract';
import { menuWasteSubmission, menuWasteSetup, menuWasteReview, type MenuWasteOptions, type MenuWasteItem, type MenuWasteReceipt, type WasteSaleChoice } from '@/lib/menu-waste-contract';
import { sendSaveRequest, wasteStorageKey, wasteEffectiveAt } from '@/lib/waste-client';
import WasteRecorder, { type IngredientPrefill } from './waste-recorder';
import PhotoWasteSuggest, { PhotoWasteOwner, reportSuggestionOutcome, type SuggestionOutcome } from './photo-waste-suggest';
import type { ResolvedSuggestion } from '@/lib/d1-waste-suggestions';
import {TaskSection,ChoiceField} from './task-form';
import {RefreshCw} from 'lucide-react';
export type WasteSection = 'record' | 'setup' | 'review';
type Pending = ({
    kind: 'entry';
    request: ReturnType<typeof menuWasteSubmission.parse>;
} | {
    kind: 'setup';
    request: ReturnType<typeof menuWasteSetup.parse>;
} | {
    kind: 'review';
    request: ReturnType<typeof menuWasteReview.parse>;
}) & { ambiguous?: true };
type Held = {
    id: string;
    name: string;
    quantity: number;
    reason: string;
    occurredAt: string;
    sourceKind: 'product' | 'recipe';
    sourceId: string;
};
const itemKey = (i: Pick<MenuWasteItem, 'kind' | 'id'>) => JSON.stringify([i.kind, i.id]);
function MenuWasteRecorderClient({ companyId, email, role, page, headerNote, section = 'record', launchCount = 0, refreshKey = 0, onEnabledChange, onDirtyChange, onSaved, onSetup, onSection, onHeldCountChange, onClosed, embedded = false }: {
    companyId: string;
    email: string;
    role: string;
    page: boolean;
    /** Shown under the Waste heading, such as the week's waste cost for managers. */
    headerNote?: React.ReactNode;
    section?: WasteSection;
    launchCount?: number;
    refreshKey?: number;
    onEnabledChange: (v: boolean) => void;
    onDirtyChange: (v: boolean) => void;
    onSaved: () => void;
    onSetup?: (id: string) => void;
    onSection?: (v: WasteSection) => void;
    /** Lets the side menu show how many entries need review. */
    onHeldCountChange?: (count: number) => void;
    /** The recording sheet closed (the café tablet ends the task then). */
    onClosed?: () => void;
    /** Shown in the page, such as the café tablet's task area, instead of the side sheet. */
    embedded?: boolean;
}) {
    const storage = wasteStorageKey(companyId, email) + ':menu';
    const [restored] = useState(() => recoverMenuWaste(storage, companyId));
    const entry = restored.pending?.kind === 'entry' ? restored.pending.request : null;
    const pageSection = page ? section : null;
    const requestVersion = JSON.stringify([refreshKey, launchCount, pageSection]);
    const [loadedVersion, setLoadedVersion] = useState(requestVersion);
    const [observedLaunch, setObservedLaunch] = useState(launchCount), [observedPage, setObservedPage] = useState(pageSection);
    const [options, setOptions] = useState<MenuWasteOptions | null>(null), [enabled, setEnabled] = useState(false), [explicitLoading, setLoading] = useState(false), [open, setOpen] = useState(!page && (!!restored.pending || launchCount > 0)), [discard, setDiscard] = useState(false);
    const [error, setError] = useState(restored.pending ? 'A previous save needs confirmation. Retry the same save.' : ''), [notice, setNotice] = useState(''), [search, setSearch] = useState(''), [selected, setSelected] = useState(entry ? itemKey({kind:entry.sourceKind,id:entry.sourceId}) : ''), [quantity, setQuantity] = useState(entry ? String(entry.quantity) : '1'), [reason, setReason] = useState(entry?.reason ?? ''), [note, setNote] = useState(entry?.note ?? ''), [mode, setMode] = useState<'unsold' | 'replacement' | 'sold'>(entry?.mode ?? 'unsold'), [modifiers, setModifiers] = useState<Record<string, number>>(Object.fromEntries((entry?.modifiers ?? []).map(m=>[m.id,m.perItem])));
    const [favorites, setFavorites] = useState<string[]>(restored.favorites), [recent, setRecent] = useState<string[]>(restored.recent), [pending, setPending] = useState<Pending | null>(restored.pending), [busy, setBusy] = useState(false), [saved, setSaved] = useState<MenuWasteReceipt | null>(null), [sales, setSales] = useState<WasteSaleChoice[]>([]), [saleKey, setSaleKey] = useState(''), [salesLoading, setSalesLoading] = useState(false);
    const [held, setHeld] = useState<Held[]>([]), [reviewId, setReviewId] = useState(''), [ingredientLaunch, setIngredientLaunch] = useState(0), [ingredientDirty, setIngredientDirty] = useState(false);
    // A photo suggestion being checked in a form, and which suggestions were saved (decision 0010).
    const [fromSuggestion, setFromSuggestion] = useState<{ operationId: string; ref: string; key: string; quantity: string; reason: string } | null>(null), [ingredientPrefill, setIngredientPrefill] = useState<IngredientPrefill | null>(null), [ingredientSuggestion, setIngredientSuggestion] = useState<{ operationId: string; ref: string; productId: string; amount: string; reason: string } | null>(null), [suggestionsSaved, setSuggestionsSaved] = useState<Record<string, SuggestionOutcome>>({});
    const manager = role === 'owner' || role === 'manager', lock = useRef(false), serverTime = useRef({ at: 0, received: 0 });
    const loading = explicitLoading || loadedVersion !== requestVersion;
    if (observedLaunch !== launchCount) { setObservedLaunch(launchCount); if (launchCount > 0) setOpen(true); }
    if (observedPage !== pageSection) { setObservedPage(pageSection); if (page) setOpen(false); }
    const item = options?.items.find(i => itemKey(i) === selected), dirty = !saved && !!(selected || pending || note), frozen = busy || !!pending;
    const view = pending?.kind === 'setup' ? 'setup' : pending?.kind === 'review' ? 'review' : pending?.kind === 'entry' ? 'record' : page ? section : 'record';
    const beginOptions = useRequestScope(companyId);
    const loadData = useCallback(() => {
        const current = beginOptions();
        return fetch('/api/waste/items?companyId=' + encodeURIComponent(companyId), { cache: 'no-store' }).then(async response => {
            if (!current()) return;
            if (response.status === 404) { setEnabled(false); onEnabledChange(false); return; }
            const data = await response.json() as MenuWasteOptions & { error?: string };
            if (!response.ok) throw Error(data.error || 'Could not load café items.');
            if (!current()) return;
            setOptions(data); setEnabled(true); onEnabledChange(true);
            serverTime.current = { at: Date.parse(data.serverNow), received: performance.now() };
            if (manager) {
                const response = await fetch('/api/waste/review?companyId=' + encodeURIComponent(companyId), { cache: 'no-store' });
                const data = await response.json() as { entries: Held[]; error?: string };
                if (!response.ok) throw Error(data.error || 'Could not load review entries.');
                if (current()) setHeld(data.entries);
            }
        }).catch(error => { if (current()) setError((error as Error).message); })
          .finally(() => { if (current()) { setLoadedVersion(requestVersion); setLoading(false); } });
    }, [companyId, manager, onEnabledChange, beginOptions, requestVersion]);
    function load() { setLoading(true); return loadData(); }
    useEffect(() => { void loadData(); }, [loadData]);
    useEffect(() => { onHeldCountChange?.(held.length); }, [held.length, onHeldCountChange]);
    useEffect(() => { onDirtyChange(dirty || ingredientDirty); }, [dirty, ingredientDirty, onDirtyChange]);
    useEffect(() => { if (!dirty)
        return; const warn = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }, [dirty]);
    const saleKind = mode === 'sold' ? item?.kind : undefined, saleId = mode === 'sold' ? item?.id : undefined;
    const salesIdentity = JSON.stringify([companyId, saleKind, saleId]);
    const beginSales = useRequestScope(salesIdentity);
    const [observedSales, setObservedSales] = useState(salesIdentity);
    if (observedSales !== salesIdentity) { setObservedSales(salesIdentity); setSales([]); setSaleKey(''); setSalesLoading(!!saleId); }
    const loadSales = useCallback((kind: 'product' | 'recipe', id: string) => {
        const current = beginSales();
        return fetch('/api/waste/sales?' + new URLSearchParams({ companyId, sourceKind: kind, sourceId: id }), { cache: 'no-store' })
            .then(async response => { const data = await response.json() as { sales: WasteSaleChoice[]; error?: string };
                if (!response.ok) throw Error(data.error || 'Could not find recorded sales.'); return data; })
            .then(data => { if (current()) setSales(data.sales); })
            .catch(error => { if (current()) setError((error as Error).message); })
            .finally(() => { if (current()) setSalesLoading(false); });
    }, [companyId, beginSales]);
    useEffect(() => { if (saleKind && saleId) void loadSales(saleKind, saleId); }, [saleKind, saleId, loadSales]);
    function remember(f: string[], r: string[]) { setFavorites(f); setRecent(r); try {
        localStorage.setItem(storage, JSON.stringify({ favorites: f, recent: r }));
    }
    catch { } }
    function markSuggestion(operationId: string, ref: string, outcome: SuggestionOutcome) {
        reportSuggestionOutcome(companyId, operationId, outcome);
        setSuggestionsSaved(old => ({ ...old, [operationId + ':' + ref]: outcome }));
    }
    function openSuggestion(entry: ResolvedSuggestion, suggestion: { operationId: string; note: string }) {
        if (entry.target.form === 'ingredient') {
            setIngredientSuggestion({ operationId: suggestion.operationId, ref: entry.ref, productId: entry.target.productId, amount: entry.quantity ?? '', reason: entry.reason });
            setIngredientPrefill({ key: Date.now(), productId: entry.target.productId, amount: entry.quantity ?? '', reason: entry.reason, note: suggestion.note });
            return;
        }
        const key = itemKey({ kind: entry.target.sourceKind, id: entry.target.sourceId });
        if (!options?.items.some(i => itemKey(i) === key && i.ready)) { setError('This item is no longer ready for waste. Choose it from the list instead.'); return; }
        setSelected(key); setQuantity(entry.quantity ?? '1'); setReason(entry.reason); setNote(suggestion.note); setMode('unsold'); setModifiers({}); setError('');
        setFromSuggestion({ operationId: suggestion.operationId, ref: entry.ref, key, quantity: entry.quantity ?? '1', reason: entry.reason });
    }
    function reset() { setFromSuggestion(null); setSelected(''); setQuantity('1'); setReason(''); setNote(''); setMode('unsold'); setModifiers({}); setSaleKey(''); setSaved(null); setError(''); setNotice(''); }
    function close(v: boolean) { if (v) {
        setOpen(true);
        return;
    } if (frozen) {
        setError('Retry this same save to confirm it before closing.');
        return;
    } if (dirty) {
        setDiscard(true);
        return;
    } setOpen(false); reset(); onClosed?.(); }
    function markAmbiguous(attempt: Pending) {
        const uncertain:Pending={...attempt,ambiguous:true};
        setPending(uncertain);
        try{sessionStorage.setItem(storage+':pending',JSON.stringify(uncertain));}catch{}
    }
    async function send(attempt: Pending) {
        if (lock.current)
            return;
        if (!navigator.onLine) {
            setError('You are offline. Reconnect before saving; keep this entry open.');
            return;
        }
        if (!pending) {
            try {
                sessionStorage.setItem(storage + ':pending', JSON.stringify(attempt));
                setPending(attempt);
            }
            catch {
                setError('This browser cannot keep the save reference safely. Nothing was sent.');
                return;
            }
        }
        lock.current = true;
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const outcome = await sendSaveRequest('/api/waste/' + (attempt.kind === 'entry' ? 'entries' : attempt.kind === 'setup' ? 'setup' : 'review'), attempt.request,fetch,attempt.ambiguous===true);
            if (outcome.kind === 'uncertain') {
                markAmbiguous(attempt);
                setError(outcome.message);
                return;
            }
            if (outcome.kind === 'saved') {
                const r = outcome.result as Partial<MenuWasteReceipt> & {
                    revision?: number;
                };
                if (!r || (attempt.kind === 'setup' ? typeof r.revision !== 'number' : r.operationId !== (attempt.kind === 'entry' ? attempt.request.operationId : attempt.request.entryId) || !['deducted', 'classified', 'held'].includes(r.status || ''))) {
                    markAmbiguous(attempt);
                    setError('We could not confirm the save. Retry this same save.');
                    return;
                }
                if (attempt.kind === 'entry') {
                    const suggestion = fromSuggestion;
                    if (suggestion && suggestion.key === itemKey({ kind: attempt.request.sourceKind, id: attempt.request.sourceId }))
                        markSuggestion(suggestion.operationId, suggestion.ref, String(attempt.request.quantity) === suggestion.quantity && attempt.request.reason === suggestion.reason ? 'confirmed' : 'edited');
                    setFromSuggestion(null);
                    setSaved(r as MenuWasteReceipt);
                    remember(favorites, [selected, ...recent.filter(i => i !== selected)].slice(0, 6));
                    onSaved();
                }
                else {
                    setNotice(attempt.kind === 'setup' ? 'Café item setting saved.' : 'Entry linked. No additional stock was deducted.');
                    setReviewId('');
                }
            }
            setPending(null);
            try {
                sessionStorage.removeItem(storage + ':pending');
            }
            catch { }
            if (outcome.kind === 'rejected')
                setError(outcome.message);
            await load();
        }
        finally {
            lock.current = false;
            setBusy(false);
        }
    }
    function save(e: React.FormEvent) {
        e.preventDefault();
        if (pending) {
            void send(pending);
            return;
        }
        if (!item)
            return;
        const choice = sales.find(s => JSON.stringify([s.applicationKey, s.lineId]) === saleKey);
        const request = { companyId, operationId: crypto.randomUUID(), sourceKind: item.kind, sourceId: item.id, sourceVersion: item.version, quantity: Number(quantity), reason: reason as 'spilled', note, mode, effectiveAt: wasteEffectiveAt(serverTime.current), modifiers: mode === 'sold' ? [] : item.modifiers.filter(m => modifiers[m.id]).map(m => ({ id: m.id, versionId: m.versionId, perItem: modifiers[m.id] })), ...(choice ? { sale: { applicationKey: choice.applicationKey, lineId: choice.lineId } } : {}) };
        const parsed = menuWasteSubmission.safeParse(request);
        if (!parsed.success) {
            setError('Choose a reason and a whole quantity from 1 to 999.');
            return;
        }
        void send({ kind: 'entry', request: parsed.data });
    }
    const list = (options?.items || []).filter(i => (i.offered || !!search) && i.name.toLowerCase().includes(search.toLowerCase()));
    function itemRows(items: MenuWasteItem[]) { return items.map(i => <div className="menu-waste-item" key={itemKey(i)}><button type="button" disabled={frozen || !i.ready} onClick={() => { setSelected(itemKey(i)); setQuantity('1'); setReason(''); setModifiers({}); setError(''); }}><strong>{i.name}</strong><small>{i.ready ? i.kind === 'recipe' ? 'Recipe ingredients deducted' : 'Individual items deducted' : i.issue}</small></button><button type="button" disabled={frozen} aria-label={(favorites.includes(itemKey(i)) ? 'Unfavorite ' : 'Favorite ') + i.name} aria-pressed={favorites.includes(itemKey(i))} onClick={() => remember(favorites.includes(itemKey(i)) ? favorites.filter(v => v !== itemKey(i)) : [...favorites, itemKey(i)].slice(0, 50), recent)}><Star size={18} fill={favorites.includes(itemKey(i)) ? 'currentColor' : 'none'}/></button>{!i.ready && manager && <Button type="button" variant="outline" disabled={frozen} onClick={() => { onSection?.('setup'); setOpen(false); }}>Set up item</Button>}</div>); }
    const selectedHeld = held.find(h => h.id === reviewId);
    const reviewSale = sales.find(s => JSON.stringify([s.applicationKey, s.lineId]) === saleKey);
    const body = <div className="menu-waste-content">
  {error && <div role="alert" className="waste-error">{error}</div>}{notice && <p role="status">{notice}</p>}
  {/* Kept mounted so a photo's other suggestions stay after one is saved. */}
  {options?.photoSuggestions?.connected && (options.photoSuggestions.enabled || role === 'owner') && <div hidden={view !== 'record' || !!saved || !!item}>{role === 'owner' && <PhotoWasteOwner companyId={companyId} enabled={options.photoSuggestions.enabled} onChange={() => void load()}/>}{options.photoSuggestions.enabled && <PhotoWasteSuggest companyId={companyId} disabled={frozen} limitReached={options.photoSuggestions.limitReached} saved={suggestionsSaved} onUse={openSuggestion}/>}</div>}
  {pending && pending.kind !== 'entry' && <div className="notice">This save needs confirmation. Details are frozen.<Button disabled={busy} onClick={() => void send(pending)}>{busy ? 'Saving…' : 'Retry same save'}</Button></div>}
  {loading && !options ? <p role="status">Loading café items…</p> : view === 'setup' && manager ? <>
   <h2>Café item setup</h2><p>Ready-made food comes from your catalog. Drinks and food made here use active recipes.</p><label>Find a catalog item<Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search croissants, bagels…"/></label>
   <div className="menu-waste-setup">{options?.items.filter(i => i.kind === 'product' && i.name.toLowerCase().includes(search.toLowerCase())).map(i => <article key={i.id}><h3>{i.name}</h3><p>{i.offered ? 'Bought ready-made café item' : 'Not yet offered in the café waste list'}</p><Button disabled={frozen} variant="outline" onClick={() => void send({ kind: 'setup', request: { companyId, productId: i.id, offered: !i.offered, expectedRevision: i.revision, operationId: crypto.randomUUID() } })}>{i.offered ? 'Remove from waste list' : 'Add to waste list'}</Button>{i.offered && !i.ready && <><p>{i.issue}</p><p>Choose <strong>each</strong>, enter how many come in a box, and count how many you have now.</p><Button disabled={frozen} onClick={() => { setOpen(false); onSetup?.(i.id); }}>Set up stock count</Button></>}</article>)}</div><p>Prepared items need a recipe in Inventory → Recipes.</p>
  </> : view === 'review' && manager ? <><h2>Waste needing review</h2><p>Nothing was taken from stock yet. Link each to a sale.</p>{!held.length && <p>No entries need review.</p>}{held.map(h => <article className="menu-waste-review" key={h.id}><strong>{h.quantity} × {h.name}</strong><p>{WASTE_REASONS.find(r => r.id === h.reason)?.label} · {new Date(h.occurredAt).toLocaleString()}</p><Button disabled={frozen} variant="outline" onClick={() => { setReviewId(h.id); void loadSales(h.sourceKind, h.sourceId); }}>Find counted sale</Button></article>)}{selectedHeld && <div className="menu-waste-review"><h3>Link {selectedHeld.name}</h3>{salesLoading ? <p>Loading recorded sales…</p> : <label>Recorded sale<select value={saleKey} disabled={frozen} onChange={e => setSaleKey(e.target.value)}><option value="">Choose a matching sale</option>{sales.map(s => <option key={JSON.stringify([s.applicationKey, s.lineId])} value={JSON.stringify([s.applicationKey, s.lineId])}>{s.name} · {new Date(s.occurredAt).toLocaleString()} · {s.available} available {s.modifiers.join(', ')}</option>)}</select></label>}<Button disabled={frozen || !saleKey} onClick={() => { if (reviewSale)
            void send({ kind: 'review', request: { companyId, entryId: selectedHeld.id, operationId: crypto.randomUUID(), sale: { applicationKey: reviewSale.applicationKey, lineId: reviewSale.lineId } } }); }}>Link without deducting stock</Button>{!salesLoading && !sales.length && <p>No eligible sale has arrived yet. Recheck after sales are confirmed.</p>}</div>}</> : saved ? <div className="waste-success" role="status"><CheckCircle2 size={36}/><h2>{saved.status === 'held' ? 'Saved for manager review' : 'Waste recorded'}</h2><p>{saved.quantity} × {saved.itemName}</p><p>{saved.message}</p><Button onClick={reset}>Record another</Button></div> : !selected ? <>
   <div className="waste-picker-heading"><h2>What was wasted?</h2></div>
   <label className="waste-picker-search">Find a café item<Input autoFocus value={search} onChange={e => setSearch(e.target.value)} placeholder="Search croissants, lattes, bagels…"/></label>
   {!search && !!list.filter(i => favorites.includes(itemKey(i))).length && <section className="waste-item-group"><h3>Favorites</h3>{itemRows(list.filter(i => favorites.includes(itemKey(i))))}</section>}
   {!search && !!recent.filter(k => list.some(i => itemKey(i) === k) && !favorites.includes(k)).length && <section className="waste-item-group"><h3>Recent</h3>{itemRows(recent.map(k => list.find(i => itemKey(i) === k)).filter((i): i is MenuWasteItem => !!i && !favorites.includes(itemKey(i))))}</section>}
   <section className="waste-item-group"><h3>{search ? 'Search results' : 'Café items'}</h3>{itemRows(search?list:list.filter(i=>!favorites.includes(itemKey(i))&&!recent.includes(itemKey(i))))}{!list.length && <p>{search?'No café items match your search. Try another name.':manager?'No café items are ready. Use Item setup for ready-made food, or add an active recipe.':'No café items are ready. Ask a manager to set up the items you offer.'}</p>}</section>
   <Button variant="ghost" disabled={frozen} onClick={() => { setIngredientLaunch(n => n + 1); setOpen(false); }}>Record ingredient waste</Button>
  </> : <form className="waste-form task-form" onSubmit={save}>
   <Button type="button" className="task-back" variant="ghost" disabled={frozen} onClick={reset}><ArrowLeft size={16}/>Choose another item</Button>
   <header className="task-form-heading"><h2>{item?.name || selected}</h2><p>Record the quantity, reason, and whether its stock has already been counted through a sale.</p>{fromSuggestion?.key === selected && <p className="photo-waste-banner" role="status">Suggested from your photo. Check the number, reason and situation before saving.</p>}</header>
   <fieldset disabled={frozen}>
     <TaskSection title="Waste details" description="Enter the number of finished items, then choose why they were wasted.">
       <div className="waste-quantity-row"><label>Number of items<Input autoFocus required type="number" min="1" max="999" step="1" value={quantity} onChange={e => setQuantity(e.target.value)}/></label><div className="waste-shortcuts" role="group" aria-label="Quick quantities">{[1, 2, 5].map(n => <Button key={n} type="button" variant="outline" aria-pressed={quantity === String(n)} onClick={() => setQuantity(String(n))}>{n}</Button>)}</div></div>
       <ChoiceField compact label="Reason for waste" value={reason} onChange={setReason} options={WASTE_REASONS.map(r=>({value:r.id,label:r.label}))}/>
     </TaskSection>
     <TaskSection title="Stock handling" description="Choose the situation so the same ingredients are not deducted twice.">
       <ChoiceField label="Which situation applies?" value={mode} onChange={value=>{setMode(value);setModifiers({});}} options={[
         {value:'unsold',label:'Unsold item',description:'Will not appear as a sale. Deduct its stock or recipe ingredients.'},
         {value:'replacement',label:'Made an extra replacement',description:'An additional preparation outside the original sale. Deduct its ingredients.'},
         {value:'sold',label:'Already recorded as a sale',description:'Link the counted sale. No additional stock deduction.'},
       ]}/>
       {mode === 'sold' && (salesLoading ? <p role="status">Loading recorded sales…</p> : <label>Counted sale<select value={saleKey} onChange={e => setSaleKey(e.target.value)}><option value="">Not found yet — send for review</option>{sales.map(s => <option key={JSON.stringify([s.applicationKey, s.lineId])} value={JSON.stringify([s.applicationKey, s.lineId])}>{s.name} · {new Date(s.occurredAt).toLocaleString()} · {s.available} available {s.modifiers.join(', ')}</option>)}</select><small>If the sale has not arrived, save for manager review. No stock is deducted.</small></label>)}
     </TaskSection>
     {mode!=='sold'&&!!item?.modifiers.length&&<TaskSection title="How it was made" description="Select the actual ingredients used for this preparation.">
       {item.choices?.map(g=><label key={g.id}>{g.name} (required)<select required value={g.modifierIds.find(id=>modifiers[id])??''} onChange={e=>setModifiers(old=>({...Object.fromEntries(Object.entries(old).filter(([id])=>!g.modifierIds.includes(id))),...(e.target.value?{[e.target.value]:1}:{})}))}><option value="">Choose one</option>{item.modifiers.filter(m=>g.modifierIds.includes(m.id)).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>)}
       {item.modifiers.filter(m=>!item.choices?.some(g=>g.modifierIds.includes(m.id))).map(m => <label key={m.id}>{m.name}<select value={modifiers[m.id] || 0} onChange={e => setModifiers(old => ({ ...old, [m.id]: Number(e.target.value) }))}><option value="0">None</option>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} per item</option>)}</select></label>)}
     </TaskSection>}
     <TaskSection title="Additional context" description="Optional details to help your manager understand the entry."><label>Note <span className="task-optional-label">Optional</span><textarea maxLength={300} rows={2} placeholder="Anything else your team should know?" value={note} onChange={e => setNote(e.target.value)}/></label></TaskSection>
   </fieldset>
   <p className="waste-impact" role="status"><strong>{mode==='sold'?'No extra stock deduction.':'Stock will be deducted.'}</strong> {mode==='sold'?(saleKey?'This entry will be linked to the selected sale.':'This entry will wait for manager review until a sale can be matched.'):`Saving records ${quantity||'0'} × ${item?.name||'this item'} as waste.`}</p>
   <div className="task-form-actions"><Button type="submit" disabled={busy || (!pending && !reason)}>{busy ? 'Saving…' : pending ? 'Retry same save' : mode === 'sold' && !saleKey ? 'Save for review' : 'Record waste'}</Button>{!frozen && <Button type="button" variant="ghost" onClick={() => setDiscard(true)}>Cancel</Button>}</div>
  </form>}
  {error && !pending && <Button variant="outline" onClick={() => void load()}>Refresh items</Button>}
 </div>;
    return <>
  {(enabled || pending) && page && <section className="menu-waste-page task-form"><div className="page-heading"><div><h1>Waste</h1>{headerNote}</div><Button type="button" variant="ghost" disabled={loading||frozen} onClick={()=>{setError('');void load();}}><RefreshCw size={16}/>Refresh</Button></div>{body}</section>}
  {(enabled || pending) && embedded && <section className="menu-waste-embedded task-form">{body}</section>}
  <Sheet open={open && !page && !embedded} onOpenChange={close}><SheetContent className="waste-sheet" showCloseButton={!frozen}><SheetTitle>Record café-item waste</SheetTitle><SheetDescription>Ready-made food and recipe-based drinks.</SheetDescription>{onSection && <Button variant="outline" disabled={busy} onClick={() => { setOpen(false); onSection('record'); }}>Open Waste page</Button>}{body}</SheetContent></Sheet>
  <WasteRecorder companyId={companyId} email={email} role={role} showButton={false} launchCount={ingredientLaunch} onDirtyChange={setIngredientDirty} onSaved={onSaved} prefill={ingredientPrefill} onEntrySaved={saved => { const suggestion = ingredientSuggestion; if (suggestion && saved.productId === suggestion.productId) markSuggestion(suggestion.operationId, suggestion.ref, (suggestion.amount === '' || saved.amount === suggestion.amount) && saved.reason === suggestion.reason ? 'confirmed' : 'edited'); setIngredientSuggestion(null); }}/>
  <AlertDialog open={discard} onOpenChange={setDiscard}><AlertDialogContent className="waste-discard-dialog"><AlertDialogTitle>Discard this unfinished entry?</AlertDialogTitle><AlertDialogDescription>No waste has been saved. Your order draft stays in place.</AlertDialogDescription><AlertDialogFooter><AlertDialogCancel>Keep entry</AlertDialogCancel><AlertDialogAction onClick={() => { reset(); setOpen(false); }}>Discard entry</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
 </>;
}

export default function MenuWasteRecorder(props: React.ComponentProps<typeof MenuWasteRecorderClient>) {
    const ready = useBrowserReady();
    return ready ? <MenuWasteRecorderClient key={JSON.stringify([props.companyId, props.email])} {...props} /> : null;
}
