// OPUS-MT English → Chinese, ONNX Community export (CC BY 4.0).
import { pipeline, env } from "@huggingface/transformers"

let input = ""
process.stdin.setEncoding("utf8")
for await (const part of process.stdin) input += part
const sentences = JSON.parse(input)
env.allowLocalModels = false
const translator = await pipeline("translation","onnx-community/opus-mt-en-zh",{
  revision:"4dc37afc6deb160f4c9048260d48019ee497658e",
  device:"cpu", dtype:"q8", session_options:{intraOpNumThreads:2},
})
const result = []
for (const sentence of sentences) {
  const [output] = await translator(sentence, {max_new_tokens:64})
  result.push(output.translation_text)
}
process.stdout.write(JSON.stringify(result))
