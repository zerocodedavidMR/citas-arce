export function Leaf() {
  return (
    <svg className="leaf" viewBox="0 0 64 64" aria-hidden="true">
      <path d="M32 3l6 12 8-4-2 16 9-6 1 6 8 1-6 9 3 4-16 6 1 5-10-1v10h-4V51l-10 1 1-5-16-6 3-4-6-9 8-1 1-6 9 6-2-16 8 4z" />
    </svg>
  );
}

export function Brand() {
  return (
    <p className="brand">
      <Leaf /> Clínica Dental Arce
    </p>
  );
}
