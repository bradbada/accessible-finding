"use client"

import { useMemo, useState } from "react"
import { Check, ChevronsUpDown, Crosshair } from "lucide-react"
import type { CampusPlace } from "@/lib/data-loader"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

const GROUPS: { title: string; match: (p: CampusPlace) => boolean }[] = [
  { title: "Buildings & landmarks", match: (p) => p.kind === "building" },
  { title: "Food, shops & services", match: (p) => !["building", "entrance", "bus_stop"].includes(p.kind) },
  { title: "Transit", match: (p) => p.kind === "bus_stop" },
  { title: "Mapped entrances", match: (p) => p.kind === "entrance" },
]

export function placeLabel(places: CampusPlace[], nodeId: string | null): string {
  if (!nodeId) return ""
  const named = places.find((p) => p.nodeId === nodeId && p.kind !== "entrance") ?? places.find((p) => p.nodeId === nodeId)
  return named?.name ?? "Point selected on map"
}

interface Props {
  label: string
  marker: "A" | "B"
  places: CampusPlace[]
  value: string | null
  onChange: (nodeId: string) => void
  picking: boolean
  onPickOnMap: () => void
  disabled?: boolean
}

export function LocationPicker({ label, marker, places, value, onChange, picking, onPickOnMap, disabled }: Props) {
  const [open, setOpen] = useState(false)
  const groups = useMemo(
    () => GROUPS.map((g) => ({ ...g, items: places.filter(g.match).sort((a, b) => a.name.localeCompare(b.name)) })).filter((g) => g.items.length),
    [places],
  )
  const text = placeLabel(places, value)

  return (
    <div className="flex items-center gap-2">
      <span
        aria-hidden
        className={cn(
          "grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold text-white",
          marker === "A" ? "bg-teal-600" : "bg-rose-600",
        )}
      >
        {marker}
      </span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-label={label}
            className="flex h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 text-left text-sm text-slate-100 transition-colors hover:border-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:opacity-50"
          >
            <span className={cn("truncate", !text && "text-slate-400")}>{text || label}</span>
            <ChevronsUpDown className="size-4 shrink-0 text-slate-400" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) min-w-[300px] p-0" align="start">
          <Command>
            <CommandInput placeholder="Search campus locations…" />
            <CommandList className="max-h-72">
              <CommandEmpty>No matching location.</CommandEmpty>
              {groups.map((g) => (
                <CommandGroup key={g.title} heading={g.title}>
                  {g.items.map((p) => (
                    <CommandItem
                      key={p.id}
                      value={`${p.name} ${p.id}`}
                      onSelect={() => {
                        onChange(p.nodeId)
                        setOpen(false)
                      }}
                    >
                      <Check className={cn("size-4", value === p.nodeId ? "opacity-100" : "opacity-0")} />
                      <span className="truncate">{p.name}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <button
        type="button"
        onClick={onPickOnMap}
        disabled={disabled}
        aria-pressed={picking}
        title={`Choose ${label.toLowerCase()} on the map`}
        className={cn(
          "grid size-10 shrink-0 place-items-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:opacity-50",
          picking ? "border-teal-500 bg-teal-600 text-white" : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500",
        )}
      >
        <Crosshair className="size-4" />
        <span className="sr-only">Pick {label.toLowerCase()} on map</span>
      </button>
    </div>
  )
}
