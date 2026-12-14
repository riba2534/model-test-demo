// A 36-second loop in 6/8. The audio track and the interactive town share one score.
export function compose(sampleRate = 24000) {
  const pcm = new Float32Array(sampleRate * 36)
  const frequency = (key: number) => 440 * 2 ** ((key - 69) / 12)
  const tau = Math.PI * 2
  function note(start: number, key: number, len: number, level: number, soft = false) {
    const base = Math.floor(start * sampleRate)
    const angle = (tau * frequency(key)) / sampleRate
    for (let i = 0; i < len * sampleRate; i++) {
      const t = i / sampleRate
      const a = i * angle
      const env = Math.min(1, t * (soft ? 8 : 110)) * Math.exp(-t * (soft ? 1.7 : 3.6)) * (1 - t / len)
      const tone =
        Math.sin(a + 0.023 * Math.sin(t * 27)) + 0.27 * Math.sin(a * 2.003) + 0.1 * Math.sin(a * 3.992)
      pcm[(i + base) % pcm.length] += tone * level * env
    }
  }
  const chords = [
    [50, 57, 62, 66, 69],
    [45, 52, 61, 64, 69],
    [47, 54, 62, 66, 71],
    [42, 49, 61, 66, 69],
    [43, 50, 59, 62, 67],
    [50, 57, 62, 66, 69],
    [40, 47, 59, 64, 67],
    [45, 52, 61, 64, 69],
  ]
  const tune = [
    [74, 0, 76, 78, 81, 0],
    [76, 0, 0, 73, 0, 69],
    [71, 0, 74, 78, 0, 76],
    [73, 0, 0, 0, 69, 71],
    [74, 0, 71, 67, 69, 0],
    [66, 0, 0, 69, 74, 0],
    [76, 0, 74, 71, 0, 67],
    [69, 0, 0, 0, 0, 0],
    [78, 0, 81, 86, 0, 81],
    [83, 0, 0, 81, 76, 0],
    [78, 0, 74, 71, 0, 74],
    [73, 0, 0, 0, 69, 0],
    [71, 0, 74, 79, 78, 0],
    [74, 0, 0, 69, 0, 66],
    [67, 0, 71, 76, 0, 74],
    [73, 0, 0, 0, 0, 0],
    [81, 0, 78, 74, 0, 69],
    [76, 0, 0, 73, 74, 0],
    [71, 0, 74, 78, 0, 81],
    [85, 0, 0, 81, 78, 0],
    [79, 0, 0, 78, 76, 0],
    [78, 0, 74, 69, 0, 66],
    [67, 71, 74, 76, 0, 73],
    [74, 0, 0, 0, 0, 0],
  ]
  tune.forEach((line, b) => {
    const chord = chords[b % 8]
    for (let j = 0; j < 6; j++) {
      const t = 1.5 * b + j * 0.25,
        idx = [0, 2, 3, 1, 4, 3][j]
      note(t, chord[idx], 1.4, j % 3 ? 0.086 : 0.16, true)
      if (line[j]) {
        note(t, line[j], 1.8, 0.235)
        note(t + 0.214, line[j], 1.5, 0.041)
      }
    }
  })
  return pcm
}
