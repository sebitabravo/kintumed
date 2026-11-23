interface Props {
  clase?: string;
}

export default function Spinner({ clase = "size-5 shrink-0" }: Props) {
  return (
    <svg
      class={`${clase} animate-spin motion-reduce:animate-none`}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="2" class="opacity-25" />
      <path d="M17 10a7 7 0 0 0-7-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
