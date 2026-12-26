/**
 * A number whose digits roll to their new value. The idea is Animate UI's Sliding Number; here
 * every digit keeps its own width, so that "11" does not look like a price tag.
 */
export function Rolling({ number }: { number: number }) {
  const digits = [...String(number)];
  return (
    <>
      <span className="for-screen-readers">{number}</span>
      <span aria-hidden="true">
        {digits.map((digit, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: the ones stay the ones, whatever they are
            key={digits.length - i}
            className="digit"
            style={{ "--digit": digit } as React.CSSProperties}
          >
            {digit}
          </span>
        ))}
      </span>
    </>
  );
}
