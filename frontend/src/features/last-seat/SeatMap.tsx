import type { FlightInfo, Seat } from './types'

/** Drawing units. The nose points left, so seat A is at the bottom of the picture. */
export const cabin = { left: 184, right: 770, middle: 178, seat: 33, firstRow: 315, pitch: 42, aisle: 27, gap: 4 } as const

export function seatPosition(seat: Pick<Seat, 'row' | 'column'>, columns: FlightInfo['columns']) {
  const index = columns.indexOf(seat.column)
  const half = columns.length / 2
  const { firstRow, pitch, middle, aisle, gap, seat: size } = cabin
  // Columns before the aisle sit below it, the others above.
  const offset = index < half
    ? aisle / 2 + (half - 1 - index) * (size + gap)
    : -aisle / 2 - size - (index - half) * (size + gap)
  return { x: firstRow + (seat.row - 1) * pitch, y: middle + offset }
}

interface SeatMapProps {
  readonly seats: readonly Seat[]
  readonly columns: FlightInfo['columns']
  readonly lastSeat: string
}

export function SeatMap({ seats, columns, lastSeat }: SeatMapProps) {
  const { left, right, middle, seat: size } = cabin
  const top = middle - 97
  const bottom = middle + 97
  return (
    <g className="aircraft">
      <defs>
        {/* The wings run out of the picture instead of ending in it. */}
        <linearGradient id="wing-fade" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={top - 40} y2={bottom + 40}>
          <stop offset="0" stopColor="#000" /><stop offset="0.14" stopColor="#fff" />
          <stop offset="0.86" stopColor="#fff" /><stop offset="1" stopColor="#000" />
        </linearGradient>
        <mask id="wing-mask" maskUnits="userSpaceOnUse" x={left} y={top - 40} width={right - left} height={bottom - top + 80}>
          <rect x={left} y={top - 40} width={right - left} height={bottom - top + 80} fill="url(#wing-fade)" />
        </mask>
      </defs>
      <g mask="url(#wing-mask)">
        <path className="wing" d={`M392 ${top}L484 ${top - 60}H584L540 ${top}ZM392 ${bottom}L484 ${bottom + 60}H584L540 ${bottom}Z`} />
      </g>
      <path className="wing" d={`M690 ${middle - 72}L742 ${middle - 104}H766L752 ${middle - 34}ZM690 ${middle + 72}L742 ${middle + 104}H766L752 ${middle + 34}Z`} />
      <path className="fuselage" d={`M${left} ${middle}C${left + 2} ${middle - 34} ${left + 44} ${top} ${left + 142} ${top}H640C686 ${top} 734 ${middle - 52} ${right} ${middle - 12}Q${right + 5} ${middle} ${right} ${middle + 12}C734 ${middle + 52} 686 ${bottom} 640 ${bottom}H${left + 142}C${left + 44} ${bottom} ${left + 2} ${middle + 34} ${left} ${middle}Z`} />
      <path className="cockpit" d={`M${left + 46} ${middle - 36}Q${left + 30} ${middle} ${left + 46} ${middle + 36}`} />
      {seats.map(seat => {
        const { x, y } = seatPosition(seat, columns)
        const last = seat.label === lastSeat
        return (
          <g key={seat.label} transform={`translate(${x} ${y})`}>
            <rect className="seat" data-state={seat.state} data-last={last || undefined} width={size} height={size} rx="7" />
            {last && <text className="seat-label" data-state={seat.state} x={size / 2} y={size / 2} dy="0.36em">{seat.label}</text>}
          </g>
        )
      })}
    </g>
  )
}
