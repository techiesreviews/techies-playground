import { ChevronDownIcon } from '@heroicons/react/16/solid'

export function Select({ id, label, value, onChange, children }) {
  return (
    <label htmlFor={id} className="grid min-w-0 grid-cols-1 gap-2 text-base/7 font-medium text-neutral-900 sm:text-sm/6">
      {label}
      <span className="inline-grid min-w-0 grid-cols-[minmax(0,1fr)_--spacing(8)]">
        <select
          id={id}
          name={id}
          value={value}
          onChange={onChange}
          className="col-span-full row-start-1 min-w-0 w-full appearance-none rounded-lg bg-white py-2.5 pr-8 pl-3 text-base/7 font-normal text-neutral-900 ring-1 ring-neutral-950/10 outline-none focus-visible:outline-2 -outline-offset-1 focus-visible:outline-teal-600 sm:py-2 sm:text-sm/6"
        >
          {children}
        </select>
        <ChevronDownIcon className="pointer-events-none col-start-2 row-start-1 size-4 shrink-0 place-self-center fill-neutral-500" />
      </span>
    </label>
  )
}
