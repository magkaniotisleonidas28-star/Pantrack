// Which café PINs are accepted (decision 0013). Shared by the server and the screens,
// so a PIN is checked as it is typed and again when it is saved.

export type PinLevel = 'manager' | 'owner';
export const PIN_LENGTH: Record<PinLevel, { min: number; max: number }> = {
  manager: { min: 4, max: 8 },
  owner: { min: 6, max: 8 },
};
// Easy to guess: one digit repeated, a straight run up or down, a repeated pair or
// triple, or one of the most common PINs.
const COMMON = new Set([
  '1004',
  '2000',
  '6969',
  '1122',
  '1313',
  '2001',
  '1010',
  '4321',
  '1212',
  '7777',
  '2580',
  '112233',
  '121212',
  '123123',
  '123321',
  '159753',
  '147258',
  '696969',
  '654321',
  '520520',
  '102030',
  '111222',
]);
export function pinProblem(pin: string, level: PinLevel): string | null {
  const { min, max } = PIN_LENGTH[level];
  const name = level === 'owner' ? 'The Owner PIN' : 'The Manager PIN';
  if (!new RegExp(`^\\d{${min},${max}}$`).test(pin))
    return `${name} must be ${min} to ${max} digits.`;
  const digits = [...pin].map(Number);
  const steps = new Set(digits.slice(1).map((d, i) => (d - digits[i] + 10) % 10));
  const repeats = (size: number) =>
    pin.length % size === 0 && pin === pin.slice(0, size).repeat(pin.length / size);
  if (
    COMMON.has(pin) ||
    (steps.size === 1 && [0, 1, 9].includes([...steps][0])) ||
    repeats(2) ||
    repeats(3)
  )
    return `${name} is too easy to guess. Choose another.`;
  return null;
}
