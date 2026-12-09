import { AtSign, Bell, BellOff, type LucideIcon } from 'lucide-react'
import type { MyChannel } from './api.ts'

/** Each notification level's icon (O3): the header's bell and the menu's choices draw the same. */
export const notifyIcon: Record<MyChannel['notify'], LucideIcon> = { all: Bell, mentions: AtSign, none: BellOff }
