"use client"

import { useEffect, useRef, useState, type PointerEvent } from "react"
import { Canvas, useFrame, useThree } from "@react-three/fiber"
import type { Group, Mesh, PerspectiveCamera } from "three"
import Field from "./field"
import { DRIVE } from "@/lib/game/config"
import { resolvePass } from "@/lib/game/pass"
import { defenderAt, defenderOnPass, PLAYS, receiverAt } from "@/lib/game/routes"
import { ballAt, throwFromDrag, type Throw } from "@/lib/game/throw"
import { QB_DEPTH, viewFor } from "@/lib/game/view"

// The throwing prototype: one endless series of plays, with no downs or score.

interface Play {
  index: number
  snapped: boolean
  time: number // seconds since the snap
  pass: { ball: Throw; at: number } | null
  done: boolean
}

function Player({ color, innerRef }: { color: string; innerRef: (node: Group | null) => void }) {
  return (
    <group ref={innerRef}>
      <mesh position={[0, 0.9, 0]}>
        <boxGeometry args={[0.8, 1.1, 0.5]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <mesh position={[0, 1.7, 0]}>
        <boxGeometry args={[0.45, 0.45, 0.45]} />
        <meshBasicMaterial color="#f2f2f2" />
      </mesh>
    </group>
  )
}

function Scene({
  play,
  aim,
  onResult,
}: {
  play: React.RefObject<Play>
  aim: React.RefObject<Throw | null>
  onResult: (text: string) => void
}) {
  const receivers = useRef<(Group | null)[]>([])
  const defenders = useRef<(Group | null)[]>([])
  const ball = useRef<Mesh>(null)
  const marker = useRef<Mesh>(null)

  const get = useThree((state) => state.get)
  const { width, height } = useThree((state) => state.size)
  const { fov, back, spread } = viewFor(width / height)
  useEffect(() => {
    const camera = get().camera as PerspectiveCamera
    camera.fov = fov
    camera.position.set(0, 2.6, QB_DEPTH + back)
    camera.lookAt(0, 0.5, -20)
    camera.updateProjectionMatrix()
  }, [get, fov, back])

  useFrame((_, delta) => {
    const now = play.current
    if (!now || !ball.current || !marker.current) return
    if (now.snapped && !now.done) now.time += Math.min(delta, 0.05)

    const plan = PLAYS[now.index % PLAYS.length].receivers.map((receiver) => ({ ...receiver, spread }))
    const { pass } = now
    const landing = pass && { x: pass.ball.target.x, z: pass.ball.target.z - QB_DEPTH }

    plan.forEach((receiver, i) => {
      const r = receiverAt(receiver, now.time)
      const d =
        pass && landing
          ? defenderOnPass(receiver, pass.at, now.time - pass.at, landing)
          : defenderAt(receiver, now.time)
      receivers.current[i]?.position.set(r.x, 0, -r.z)
      defenders.current[i]?.position.set(d.x, 0, -d.z)
    })

    const preview = pass?.ball ?? aim.current
    marker.current.visible = preview !== null && preview !== undefined
    if (preview) marker.current.position.set(preview.target.x, 0.05, QB_DEPTH - preview.target.z)

    ball.current.visible = pass !== null
    if (pass) {
      const at = ballAt(pass.ball, Math.min(now.time - pass.at, pass.ball.flightTime))
      ball.current.position.set(at.x, at.y, QB_DEPTH - at.z)
    }

    if (now.done) return
    if (pass && landing && now.time - pass.at >= pass.ball.flightTime) {
      now.done = true
      const result = resolvePass(
        landing,
        plan.map((receiver) => receiverAt(receiver, now.time)),
        plan.map((receiver) => defenderOnPass(receiver, pass.at, pass.ball.flightTime, landing)),
      )
      onResult(
        result.kind === "complete"
          ? `Caught! ${result.yards} yards`
          : result.kind === "intercepted"
            ? "Intercepted"
            : "Incomplete",
      )
    } else if (!pass && now.time >= DRIVE.pocketSeconds) {
      now.done = true
      onResult("Sacked")
    }
  })

  return (
    <>
      <color attach="background" args={["#10131b"]} />
      <Field ballOn={DRIVE.startLine} />
      {[0, 1, 2].map((i) => (
        <group key={i}>
          <Player color="#00e2c3" innerRef={(node) => void (receivers.current[i] = node)} />
          <Player color="#ff2a6d" innerRef={(node) => void (defenders.current[i] = node)} />
        </group>
      ))}
      <mesh ref={ball} visible={false}>
        <sphereGeometry args={[0.18, 12, 12]} />
        <meshBasicMaterial color="#c8743a" />
      </mesh>
      <mesh ref={marker} visible={false} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[1, 1.3, 32]} />
        <meshBasicMaterial color="#ffd166" />
      </mesh>
    </>
  )
}

export default function Game() {
  const play = useRef<Play>({ index: 0, snapped: false, time: 0, pass: null, done: false })
  const aim = useRef<Throw | null>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  const [message, setMessage] = useState("Pull back, aim and let go")

  // Set up the next play shortly after this one ends.
  const [finished, setFinished] = useState(0)
  useEffect(() => {
    if (finished === 0) return
    const timer = setTimeout(() => {
      play.current = { index: finished, snapped: true, time: 0, pass: null, done: false }
      aim.current = null
      setMessage(PLAYS[finished % PLAYS.length].name)
    }, 1500)
    return () => clearTimeout(timer)
  }, [finished])

  const drag = (event: PointerEvent) => {
    if (!start.current) return null
    const height = event.currentTarget.clientHeight
    return throwFromDrag((event.clientX - start.current.x) / height, (event.clientY - start.current.y) / height)
  }

  return (
    <div
      className="relative h-[calc(100dvh-4rem)] touch-none select-none"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        start.current = { x: event.clientX, y: event.clientY }
        play.current.snapped = true // the first play waits for a touch
      }}
      onPointerMove={(event) => {
        aim.current = drag(event)
      }}
      onPointerUp={(event) => {
        const ball = drag(event)
        start.current = null
        aim.current = null
        const now = play.current
        if (ball && !now.pass && !now.done) now.pass = { ball, at: now.time }
      }}
      onPointerCancel={() => {
        start.current = null
        aim.current = null
      }}
    >
      <Canvas dpr={[1, 1.5]} camera={{ far: 200 }}>
        <Scene
          play={play}
          aim={aim}
          onResult={(text) => {
            setMessage(text)
            setFinished((count) => count + 1)
          }}
        />
      </Canvas>
      <p
        role="status"
        className="pointer-events-none absolute inset-x-0 top-6 text-center text-2xl font-bold text-white"
      >
        {message}
      </p>
    </div>
  )
}
