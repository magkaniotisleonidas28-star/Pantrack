// How Staff screens word amounts (the owner's request, 2026-12-10). Recipes show a product's own
// measure first when it has one ("2 pumps", with "1 fl oz" beside it), and unit names instead of
// their codes ("fl oz", never "fl_oz_us"). Stock is worded like the manager's list: containers
// first ("about 2½ bottles"), with the everyday amount beside it. Nothing here involves prices.
// Staff count a measured product bought in containers as full ones plus ¼, ½ or ¾ of the open one
// (step 2, the owner's choice), as the manager count does.
import type { ExactQuantity } from './inventory-consumption-contract';
import type { ManagedInventoryRecord } from './inventory-management-contract';
import {
  curatedUnit,
  formatCanonical,
  toCanonical,
  type UnitDefinition,
} from './inventory-quantities';
import { formatInUnit } from './stock-pack-quantities';
import {
  formatEveryday,
  fractionOfPack,
  friendlyContainers,
  plural,
  shortUnitLabel,
  type MeasurementSystem,
} from './unit-preferences';

/** The main wording, and a smaller one shown beside it (or null). */
export type StaffAmount = { main: string; also: string | null };

const QUARTERS = ['', '¼', '½', '¾'];

/** A count of measures in quarters where it comes out exactly ("1½"), else up to 2 decimals. */
function measures(value: number): string {
  const quarters = Math.round(value * 4);
  if (quarters > 0 && Math.abs(value * 4 - quarters) < 0.02) {
    const whole = Math.floor(quarters / 4);
    return `${whole || ''}${QUARTERS[quarters % 4]}` || '0';
  }
  return String(Math.round(value * 100) / 100);
}

function inMeasure(q: ExactQuantity, unit: UnitDefinition): string {
  const value = Number(formatInUnit(q, unit, 3));
  // "½ pump" and "1 pump", "1½ pumps".
  return `${measures(value)} ${plural(unit.label, value > 1 ? 2 : 1)}`;
}

function unitOf(id: string): UnitDefinition | null {
  try {
    return curatedUnit(id);
  } catch {
    return null;
  }
}

/** A recipe ingredient's amount for Staff: the product's own measure first, when it has one. */
export function staffRecipeAmount(
  ingredient: { productId: string; quantity: number; unit: string },
  record: ManagedInventoryRecord | undefined,
  system: MeasurementSystem,
): StaffAmount {
  const number = ingredient.quantity.toLocaleString();
  const own = record?.measurementUnit?.kind === 'custom' ? record.measurementUnit : null;
  // A product's own measure belongs to its café and product; everyday units to none.
  const scope =
    own?.kind === 'custom'
      ? { companyId: own.companyId, productId: own.productId }
      : { companyId: '', productId: ingredient.productId };
  try {
    if (own && ingredient.unit === own.id) {
      const q = toCanonical(String(ingredient.quantity), own, scope);
      return {
        main: inMeasure(q, own),
        also: q.dimension === 'count' ? null : formatEveryday(q, system),
      };
    }
    const unit = unitOf(ingredient.unit);
    if (unit) {
      const written = `${number} ${shortUnitLabel(unit.id)}`;
      if (!own || own.dimension !== unit.dimension) return { main: written, also: null };
      const q = toCanonical(String(ingredient.quantity), unit, scope);
      return { main: inMeasure(q, own), also: written };
    }
  } catch {
    // An amount Pantrack can't convert is shown as written.
  }
  return { main: `${number} ${shortUnitLabel(ingredient.unit)}`, also: null };
}

/** What's on hand for Staff: containers first, as on the manager's stock list. */
export function staffStockAmount(
  record: ManagedInventoryRecord,
  system: MeasurementSystem,
): StaffAmount {
  const everyday = formatEveryday(record.onHand, system);
  const containers = record.purchase
    ? friendlyContainers(record.onHand, record.purchase.quantity, record.purchase.label)
    : '';
  return containers ? { main: containers, also: everyday } : { main: everyday, also: null };
}

/** Whether a Staff count asks for ¼, ½ or ¾ of an open container instead of loose units. */
export function countsOpenContainer(record: ManagedInventoryRecord): boolean {
  return (
    !!record.purchase &&
    !!record.measurementUnit &&
    record.dimension !== 'count' &&
    /^[1-9]\d*$/.test(record.purchase.quantity.minor)
  );
}

const CANONICAL = { volume: 'mL', mass: 'g', count: 'each' } as const;

/** What ¼, ½ or ¾ of the open container (or none) adds to a count, as its remainder. */
export function openContainerRemainder(record: ManagedInventoryRecord, quarters: 0 | 1 | 2 | 3) {
  if (!countsOpenContainer(record)) throw new Error('This product isn’t counted by containers.');
  return {
    remainder: formatCanonical(fractionOfPack(record.purchase!.quantity, quarters)),
    remainderUnitId: CANONICAL[record.dimension],
  };
}
