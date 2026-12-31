/**
 * A place as it really looks, taken from its 3D room, with its lamps alive. The pictures are in public/places.
 * The box it stands in is filled and cropped, and the lamps stay on their fittings at any shape.
 */
import { Link } from 'react-router'
import './room.css'

/** Where the lamps are in each picture: left and top, in percent. */
const LAMPS: Record<string, [x: number, y: number][]> = {
  basement: [[33.6, 26.5], [62.5, 25.3], [42.1, 33.5], [55.6, 37.6]],
}

export type Room = 'office' | 'clinic' | 'basement' | 'warehouse' | 'security' | 'hall'

/** Where each server of the office stands in its picture: the middle of its rack, in percent from the left. */
const RACKS: Record<string, number> = { 'dns-01': 13.2, 'db-01': 30, 'web-01': 47.7, 'files-01': 65, 'backup-01': 84.4 }

/** A server with work still open: its rack is lit, and pressing it goes back to the work. */
export type Alert = { server: string; to: string; label: string }

export default function RoomPicture({ room, alerts }: { room: Room; alerts?: Alert[] }) {
  return (
    <div className="room">
      <div className="room-frame">
        <img src={`/places/${room}.jpg`} alt="" width={1600} height={900} />
        {alerts?.map((a) => <Link key={a.server} to={a.to} aria-label={a.label} title={a.label} className="room-alert" style={{ left: `${RACKS[a.server]}%` }} />)}
        {LAMPS[room]?.map(([x, y], i) => <span key={i} aria-hidden className="room-lamp" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${i * -1.7}s` }} />)}
      </div>
    </div>
  )
}
