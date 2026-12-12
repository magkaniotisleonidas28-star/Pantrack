import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox';
import { matchesSearch, type SearchOption } from '@/lib/search-match';

export type { SearchOption };

/**
 * A dropdown you can type into to narrow a long list, such as a Clover menu or
 * the recipe list. It keeps the plain-select contract: an id string, '' for none.
 */
export default function SearchSelect({
  options,
  value,
  onChange,
  placeholder,
  disabled,
  empty = 'No matches.',
  className,
}: {
  options: SearchOption[];
  value: string;
  onChange: (id: string) => void;
  placeholder: string;
  disabled?: boolean;
  empty?: string;
  className?: string;
}) {
  const selected = options.find((option) => option.id === value) ?? null;
  return (
    <Combobox<SearchOption>
      items={options}
      value={selected}
      onValueChange={(option) => onChange(option?.id ?? '')}
      itemToStringLabel={(option) => option.label}
      isItemEqualToValue={(item, current) => item.id === current.id}
      filter={matchesSearch}
      disabled={disabled}
    >
      <ComboboxInput
        className={className ?? 'w-full'}
        placeholder={placeholder}
        disabled={disabled}
        showClear={!!selected && !disabled}
      />
      <ComboboxContent>
        <ComboboxEmpty>{empty}</ComboboxEmpty>
        <ComboboxList>
          {(option: SearchOption) => (
            <ComboboxItem key={option.id} value={option}>
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {option.detail && (
                <span className="shrink-0 text-xs text-muted-foreground">{option.detail}</span>
              )}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
