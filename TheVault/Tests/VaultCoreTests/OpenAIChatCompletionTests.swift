import Foundation
import XCTest
@testable import VaultCore

final class OpenAIChatCompletionTests: XCTestCase {
    func testReasoningRequestUsesSupportedFieldsInBothModes() throws {
        for model in ["gpt-6.2-sol", "gpt-6.2-astra"] {
            for streaming in [false, true] {
                let body = try requestBody(model: model, streaming: streaming)
                XCTAssertEqual(body["model"] as? String, model)
                XCTAssertEqual(body["reasoning_effort"] as? String, "medium")
                XCTAssertEqual(body["max_completion_tokens"] as? Int, 8192)
                XCTAssertEqual(body["service_tier"] as? String, "default")
                XCTAssertNil(body["temperature"])
                XCTAssertNil(body["max_tokens"])
                XCTAssertEqual(body["stream"] as? Bool, streaming ? true : nil)
                let options = body["stream_options"] as? [String: Bool]
                XCTAssertEqual(options?["include_usage"], streaming ? true : nil)

                let messages = try XCTUnwrap(body["messages"] as? [[String: Any]])
                XCTAssertEqual(messages.compactMap { $0["role"] as? String }, ["system", "assistant", "user"])
                let content = try XCTUnwrap(messages.last?["content"] as? [[String: Any]])
                XCTAssertEqual(content.compactMap { $0["type"] as? String }, ["text", "image_url"])
                let image = try XCTUnwrap(content.last?["image_url"] as? [String: String])
                XCTAssertEqual(image["url"], "data:image/png;base64,AAE=")
            }
        }
    }

    func testLegacyModelKeepsItsExistingSamplingAndOutputLimit() throws {
        let body = try requestBody(model: "gpt-4o-mini", streaming: true)
        XCTAssertEqual(body["max_tokens"] as? Int, 700)
        XCTAssertEqual(body["temperature"] as? Double, 0.4)
        XCTAssertNil(body["reasoning_effort"])
        XCTAssertNil(body["max_completion_tokens"])
        XCTAssertEqual((body["stream_options"] as? [String: Bool])?["include_usage"], true)
    }

    func testUsageOnlyStreamEventIncludesReasoningAndCachePricing() throws {
        let delta = try decode("""
        {"choices":[{"delta":{"content":"Take Bash."}}],"usage":null}
        """)
        XCTAssertEqual(delta.delta, "Take Bash.")
        XCTAssertNil(delta.usage)

        let finalEvent = try decode("""
        {
          "choices": [],
          "service_tier": "default",
          "usage": {
            "prompt_tokens": 2500,
            "completion_tokens": 500,
            "prompt_tokens_details": {"cached_tokens": 1000, "cache_write_tokens": 1000},
            "completion_tokens_details": {"reasoning_tokens": 300}
          }
        }
        """)
        let usage = try XCTUnwrap(finalEvent.usage)
        XCTAssertNil(finalEvent.delta)
        XCTAssertEqual(usage.totalTokens, 3000)
        XCTAssertEqual(usage.reasoningTokens, 300)
        XCTAssertEqual(
            try XCTUnwrap(usage.estimatedStandardCost(model: "gpt-6.2-sol", serviceTier: finalEvent.serviceTier)),
            0.0086,
            accuracy: 0.0000001
        )
        XCTAssertNil(usage.estimatedStandardCost(model: "custom-model", serviceTier: finalEvent.serviceTier))
        XCTAssertNil(usage.estimatedStandardCost(model: "gpt-6.2-sol", serviceTier: "priority"))
    }

    func testNonStreamingResponseReportsContentAndUsageTogether() throws {
        let response = try decode("""
        {
          "choices": [{"message": {"content": "Upgrade Bash."}}],
          "usage": {"prompt_tokens": 2500, "completion_tokens": 500}
        }
        """)
        XCTAssertEqual(response.answer, "Upgrade Bash.")
        let usage = try XCTUnwrap(response.usage)
        XCTAssertEqual(usage.totalTokens, 3000)
        XCTAssertEqual(usage.reasoningTokens, 0)
        XCTAssertEqual(
            try XCTUnwrap(usage.estimatedStandardCost(model: "gpt-6.2-astra", serviceTier: response.serviceTier)),
            0.04,
            accuracy: 0.0000001
        )
    }

    func testLongReasoningRequestDoesNotUseShortContextPrices() throws {
        let response = try decode("""
        {"choices":[],"usage":{"prompt_tokens":272001,"completion_tokens":500}}
        """)
        let usage = try XCTUnwrap(response.usage)
        XCTAssertEqual(usage.totalTokens, 272501)
        XCTAssertNil(usage.estimatedStandardCost(model: "gpt-6.2-sol", serviceTier: "default"))
    }

    private func requestBody(model: String, streaming: Bool) throws -> [String: Any] {
        let request = try OpenAIChatCompletion.request(
            model: model, apiKey: "test", system: "Coach the player.",
            history: [("assistant", "Previous answer.")],
            question: "Which card?", screenshotPNG: Data([0, 1]),
            streaming: streaming
        )
        let data = try XCTUnwrap(request.httpBody)
        return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    private func decode(_ string: String) throws -> OpenAIChatCompletion.Response {
        try JSONDecoder().decode(OpenAIChatCompletion.Response.self, from: Data(string.utf8))
    }
}
