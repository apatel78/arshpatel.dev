import { FIELD } from "@/lib/game/config"

// Downfield is negative z in Three.js, so everything below flips z.
export default function Field({ ballOn }: { ballOn: number }) {
  const goal = FIELD.length - ballOn
  const lines = Array.from({ length: 21 }, (_, i) => i * 5 - ballOn).filter((z) => z > -15 && z <= goal)

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, -40]}>
        <planeGeometry args={[140, 220]} />
        <meshBasicMaterial color="#1f5c33" />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.01, -(goal + FIELD.endZone / 2)]}>
        <planeGeometry args={[FIELD.halfWidth * 2, FIELD.endZone]} />
        <meshBasicMaterial color="#00806f" />
      </mesh>
      {lines.map((z) => (
        <mesh key={z} rotation-x={-Math.PI / 2} position={[0, 0.02, -z]}>
          <planeGeometry args={[FIELD.halfWidth * 2, z === goal ? 0.4 : 0.15]} />
          <meshBasicMaterial color="#e8f0ea" />
        </mesh>
      ))}
      {[-1, 1].map((side) => (
        <mesh key={side} rotation-x={-Math.PI / 2} position={[side * FIELD.halfWidth, 0.02, -(goal - 50)]}>
          <planeGeometry args={[0.3, 120]} />
          <meshBasicMaterial color="#e8f0ea" />
        </mesh>
      ))}
    </group>
  )
}
