import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import SearchSelect from '../../src/components/workspace/search-select';

const options = [
  { id: 'K7QZ2M9XWQ4PA', label: 'Iced Oat Latte', detail: 'K7QZ2M9XWQ4PA' },
  { id: 'B2MUFFIN00001', label: 'Blueberry Muffin', detail: 'B2MUFFIN00001' },
  { id: 'C3CROISSANT01', label: 'Butter Croissant', detail: 'C3CROISSANT01' },
];
const fixture = { changes: [] as string[] };
(window as unknown as { pickerFixture: typeof fixture }).pickerFixture = fixture;

function Picker() {
  const [value, setValue] = useState('');
  return (
    <label>
      Clover item
      <SearchSelect
        options={options}
        value={value}
        onChange={(id) => {
          fixture.changes.push(id);
          setValue(id);
        }}
        placeholder="Search Clover items by name or ID"
        empty="Nothing matches."
      />
      <output data-testid="saved">{value}</output>
    </label>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Picker />
  </StrictMode>,
);
