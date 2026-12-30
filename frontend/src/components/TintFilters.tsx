import { colorIds, tintMatrix } from '../colors';

/** One reusable filter per colour. Images refer to them as `url(#tint-blue)`. */
export default function TintFilters() {
  return (
    <svg aria-hidden="true" width="0" height="0" className="absolute">
      {colorIds.map((id) => (
        <filter key={id} id={`tint-${id}`} colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values={tintMatrix(id)} />
        </filter>
      ))}
    </svg>
  );
}
