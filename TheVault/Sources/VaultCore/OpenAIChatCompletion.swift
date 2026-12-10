import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// The OpenAI Chat Completions contract used by the native Run Coach.
public enum OpenAIChatCompletion {
    public static let reasoningModels = ["gpt-6.2-sol", "gpt-6.2-astra"]

    public static func request(
        model: String,
        apiKey: String,
        system: String,
        history: [(role: String, text: String)],
        question: String,
        screenshotPNG: Data?,
        streaming: Bool
    ) throws -> URLRequest {
        let url = URL(string: "https://api.openai.com/v1/chat/completions")!
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(apiKey)", forHTTPHeaderField: "Authorization")

        let usesReasoning = reasoningModels.contains(model)
        let instructionRole = usesReasoning ? "developer" : "system"
        var messages: [[String: Any]] = [["role": instructionRole, "content": system]]
        messages += history.map { ["role": $0.role, "content": $0.text] }
        var content: [[String: Any]] = [["type": "text", "text": question]]
        if let screenshotPNG {
            content.append([
                "type": "image_url",
                "image_url": [
                    "url": "data:image/png;base64,\(screenshotPNG.base64EncodedString())",
                    "detail": "auto",
                ],
            ])
        }
        messages.append(["role": "user", "content": content])

        var body: [String: Any] = ["model": model, "messages": messages]
        if usesReasoning {
            body["reasoning_effort"] = "medium"
            // This budget includes both reasoning and visible answer tokens.
            body["max_completion_tokens"] = 8192
            body["service_tier"] = "default"
        } else {
            body["max_tokens"] = 700
            body["temperature"] = 0.4
        }
        if streaming {
            request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
            body["stream"] = true
            body["stream_options"] = ["include_usage": true]
        }
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        return request
    }

    /// One JSON response or one SSE data event, including a usage-only event.
    public struct Response: Decodable {
        public let usage: Usage?
        public let serviceTier: String?
        private let choices: [Choice]

        public var answer: String? { choices.first?.message?.content }
        public var delta: String? { choices.first?.delta?.content }
        public var finishReason: String? { choices.first?.finishReason }

        private enum CodingKeys: String, CodingKey {
            case choices, usage
            case serviceTier = "service_tier"
        }

        private struct Choice: Decodable {
            let message: Content?
            let delta: Content?
            let finishReason: String?

            enum CodingKeys: String, CodingKey {
                case message, delta
                case finishReason = "finish_reason"
            }
        }

        private struct Content: Decodable {
            let content: String?
        }
    }

    public struct Usage: Decodable {
        public let promptTokens: Int
        /// Includes reasoning tokens. Add prompt tokens, but do not add reasoning again.
        public let completionTokens: Int
        public var totalTokens: Int { promptTokens + completionTokens }
        public var reasoningTokens: Int { completionDetails?.reasoningTokens ?? 0 }

        private let promptDetails: PromptDetails?
        private let completionDetails: CompletionDetails?

        private enum CodingKeys: String, CodingKey {
            case promptTokens = "prompt_tokens"
            case completionTokens = "completion_tokens"
            case promptDetails = "prompt_tokens_details"
            case completionDetails = "completion_tokens_details"
        }

        private struct PromptDetails: Decodable {
            let cachedTokens: Int?
            let cacheWriteTokens: Int?

            enum CodingKeys: String, CodingKey {
                case cachedTokens = "cached_tokens"
                case cacheWriteTokens = "cache_write_tokens"
            }
        }

        private struct CompletionDetails: Decodable {
            let reasoningTokens: Int?

            enum CodingKeys: String, CodingKey {
                case reasoningTokens = "reasoning_tokens"
            }
        }

        public func estimatedStandardCost(model: String, serviceTier: String?) -> Double? {
            guard serviceTier == nil || serviceTier == "default" else { return nil }
            // The estimate below covers standard short-context rates only.
            if OpenAIChatCompletion.reasoningModels.contains(model), promptTokens > 272_000 {
                return nil
            }
            // Standard short-context USD per million tokens as of 2026-12-06.
            // https://developers.openai.com/api/docs/pricing
            // Cache writes use the Chat Completions default 30-minute duration.
            let rates: (input: Double, cached: Double, cacheWrite: Double, output: Double)
            switch model {
            case "gpt-6.2-sol": rates = (2, 0.10, 2.50, 10)
            case "gpt-6.2-astra": rates = (8, 0.40, 10, 40)
            case "gpt-4o-mini", "gpt-4o-mini-2024-07-18": rates = (0.15, 0.075, 0.15, 0.60)
            case "gpt-4o", "gpt-4o-2024-08-06", "gpt-4o-2024-11-20": rates = (2.50, 1.25, 2.50, 10)
            case "gpt-4.1-mini", "gpt-4.1-mini-2025-04-14": rates = (0.40, 0.10, 0.40, 1.60)
            case "gpt-4.1", "gpt-4.1-2025-04-14": rates = (2, 0.50, 2, 8)
            default: return nil
            }
            let cached = promptDetails?.cachedTokens ?? 0
            let written = promptDetails?.cacheWriteTokens ?? 0
            let uncached = max(0, promptTokens - cached - written)
            return (Double(uncached) * rates.input + Double(cached) * rates.cached
                    + Double(written) * rates.cacheWrite + Double(completionTokens) * rates.output) / 1_000_000
        }
    }
}
