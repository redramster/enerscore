import { CLEF_PATHS } from '../clefs';

/** The G clef outline fitted into a 32 x 32 box. The clef data has y upward, in stave spaces. */
const CLEF = (() => {
  const top = 4.392;
  const scale = 24 / (top + 2.632);
  const left = (32 - 2.684 * scale) / 2;
  const point = (x: number, y: number) => `${(left + x * scale).toFixed(2)} ${(4 + (top - y) * scale).toFixed(2)}`;
  return CLEF_PATHS.G.map(([cmd, ...nums]) => {
    const pairs: string[] = [];
    for (let i = 0; i < nums.length; i += 2) pairs.push(point(nums[i] as number, nums[i + 1] as number));
    return `${cmd} ${pairs.join(' ')}`;
  }).join(' ');
})();

export function Logo() {
  return (
    <div className="brand">
      <svg className="logoMark" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="8" />
        <path d={CLEF} />
      </svg>
      <span className="logoWord">Enerscore</span>
    </div>
  );
}
