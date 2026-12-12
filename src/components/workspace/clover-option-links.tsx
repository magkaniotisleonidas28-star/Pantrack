'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import SearchSelect from './search-select';
import type { CloverOptionLinkView } from '@/lib/d1-clover-option-links';

type Item = { id: string; name: string };
export type CloverOptionSet = { id: string; name: string; choices: Item[] };

/** Link each option-set choice to its Clover option once (decision 0009 step 4). */
export default function CloverOptionLinks({
  optionSets,
  links,
  modifiers,
  busy,
  onAction,
}: {
  optionSets: CloverOptionSet[];
  links: CloverOptionLinkView[];
  modifiers: Item[];
  busy: boolean;
  onAction: (action: 'linkOption' | 'unlinkOption', extra: Record<string, unknown>) => void;
}) {
  const [setId, setSetId] = useState(''),
    [picked, setPicked] = useState<Record<string, string>>({});
  const set = optionSets.find((s) => s.id === setId);
  const setOptions = optionSets.map((s) => ({ id: s.id, label: s.name }));
  const modifierOptions = modifiers.map((m) => ({ id: m.id, label: m.name, detail: m.id }));
  return (
    <section style={{ marginTop: 20 }}>
      <h3>Link option-set choices</h3>
      <p>
        Link each choice, such as Oat milk, to its Clover option once. Every item using that set,
        now or later, then recognizes it in Clover sales. A modifier mapped on one item above takes
        priority.
      </p>
      {!optionSets.length ? (
        <p>Add option sets under Inventory → Recipes first.</p>
      ) : (
        <>
          <label>
            Option set
            <SearchSelect
              options={setOptions}
              value={setId}
              onChange={(id) => {
                setSetId(id);
                setPicked({});
              }}
              placeholder="Search option sets"
              empty="No option set matches."
            />
          </label>
          {set && !modifiers.length && <p>Load Clover modifiers to choose their options.</p>}
          {set && (
            <ul className="clover-option-links">
              {set.choices.map((choice) => {
                const linked = links.filter((l) => l.setId === set.id && l.choiceId === choice.id);
                const modifier = modifiers.find((m) => m.id === picked[choice.id]);
                return (
                  <li key={choice.id}>
                    <strong>{choice.name}</strong>
                    <span>
                      {linked.length
                        ? linked.map((l) => (
                            <span key={l.modifierId} className="sample-tag">
                              {l.modifierName}
                              <button
                                type="button"
                                disabled={busy}
                                aria-label={`Unlink ${l.modifierName} from ${choice.name}`}
                                onClick={() =>
                                  onAction('unlinkOption', {
                                    setId: set.id,
                                    modifierId: l.modifierId,
                                  })
                                }
                              >
                                ×
                              </button>
                            </span>
                          ))
                        : 'Not linked'}
                    </span>
                    {modifiers.length > 0 && (
                      <span>
                        <label>
                          <span className="sr-only">Clover option for {choice.name}</span>
                          <SearchSelect
                            options={modifierOptions}
                            value={picked[choice.id] ?? ''}
                            onChange={(id) => setPicked({ ...picked, [choice.id]: id })}
                            placeholder="Search Clover options"
                            empty="No loaded Clover option matches. Load more modifiers if it isn’t here yet."
                          />
                        </label>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={busy || !modifier}
                          onClick={() =>
                            modifier &&
                            onAction('linkOption', {
                              setId: set.id,
                              choiceId: choice.id,
                              modifierId: modifier.id,
                              modifierName: modifier.name,
                            })
                          }
                        >
                          Link
                        </Button>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
