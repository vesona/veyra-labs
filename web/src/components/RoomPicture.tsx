/**
 * A place as it really looks, taken from its 3D room (public/places), small and sharp. Its lights say how far the
 * day is: each finished part of the work turns on one more. In the Operations Room the lights are the racks.
 */
import { Link } from 'react-router'
import './room.css'

export type Room = 'office' | 'clinic' | 'basement' | 'warehouse' | 'security' | 'hall'

/** Where the lamps are in each picture: left and top, in percent. */
const LAMPS: Record<Exclude<Room, 'office'>, [x: number, y: number][]> = {
  basement: [[41.1, 29.6], [60.7, 29.6], [45, 32.4], [55.8, 36.5]],
  clinic: [[50, 7.4], [39, 30], [69, 31]],
  warehouse: [[15, 9], [45, 17], [78, 14]],
  security: [[51, 24], [41.7, 37], [58.9, 37]],
  hall: [[50, 15.6], [26, 62], [74, 62]],
}

/** Where each server of the office stands in its picture: the middle of its rack, in percent from the left. */
const RACKS: Record<string, number> = { 'dns-01': 13.2, 'db-01': 30, 'web-01': 47.7, 'files-01': 65, 'backup-01': 84.4 }

/** A server with work still open: its rack is marked, and pressing it goes back to the work. */
export type Alert = { server: string; to: string; label: string }

export default function RoomPicture({ room, about, to, lit, alerts }: {
  room: Room; about: string; /** Where pressing the picture goes. */ to: string; /** How much of the day's work is done, 0 to 1. */ lit: number; alerts?: Alert[]
}) {
  const places = room === 'office' ? Object.values(RACKS) : LAMPS[room]
  const on = Math.round(lit * places.length)
  return (
    <div className="room">
      <img src={`/places/${room}.webp`} alt="" width={960} height={540} style={{ filter: `brightness(${0.95 + 0.15 * lit})` }} />
      {room === 'office'
        ? Object.values(RACKS).map((x, i) => <span key={x} aria-hidden className="room-rack" data-on={i < on} style={{ left: `${x}%` }} />)
        : LAMPS[room].map(([x, y], i) => <span key={i} aria-hidden className="room-lamp" data-on={i < on} style={{ left: `${x}%`, top: `${y}%` }} />)}
      <Link to={to} aria-label={about} className="absolute inset-0 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-accent" />
      {alerts?.map((a) => <Link key={a.server} to={a.to} aria-label={a.label} title={a.label} className="room-alert" style={{ left: `${RACKS[a.server]}%` }} />)}
    </div>
  )
}
