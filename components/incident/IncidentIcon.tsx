import {
    Anchor,
    Car,
    CloudLightning,
    CreditCard,
    Droplets,
    Flame,
    Flower2,
    HandHelping,
    HeartPulse,
    KeyRound,
    LockOpen,
    PawPrint,
    Plane,
    Smartphone,
    SquareSplitHorizontal,
    Wrench,
    type LucideIcon,
} from "lucide-react"
import type { IncidentId } from "@/lib/incidents/catalogue"

const ICONS: Record<IncidentId, LucideIcon> = {
    crash: Car,
    breakdown: Wrench,
    windscreen: SquareSplitHorizontal,
    "vehicle-theft": KeyRound,
    water: Droplets,
    fire: Flame,
    "break-in": LockOpen,
    "natural-event": CloudLightning,
    hospital: HeartPulse,
    pet: PawPrint,
    travel: Plane,
    boat: Anchor,
    "harm-to-others": HandHelping,
    fraud: CreditCard,
    belongings: Smartphone,
    "loss-of-life": Flower2,
}

export function IncidentIcon({ id, className }: { id: IncidentId; className?: string }) {
    const Icon = ICONS[id]
    return <Icon className={className} strokeWidth={1.75} aria-hidden="true" />
}
