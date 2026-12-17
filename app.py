import os

from flask import Flask, jsonify, render_template, request
from werkzeug.exceptions import HTTPException

from faissdb import PROMPT, answer_question, build_retriever
from langchain_core.output_parsers import StrOutputParser
from langchain_ollama import ChatOllama

app = Flask(__name__)
_chatbot: tuple[object, object] | None = None


def get_chatbot() -> tuple[object, object]:
    global _chatbot
    if _chatbot is None:
        retriever = build_retriever()
        chain = PROMPT | ChatOllama(model="llama3.2", temperature=0) | StrOutputParser()
        _chatbot = (retriever, chain)
    return _chatbot


@app.errorhandler(HTTPException)
def handle_http_error(error: HTTPException):
    return jsonify({"error": error.description}), error.code


@app.get("/")
def home():
    return render_template("index.html")


@app.post("/api/chat")
def chat():
    payload = request.get_json()
    if not isinstance(payload, dict):
        return jsonify({"error": "Send a JSON object with a message."}), 400

    question = payload.get("message")
    if not isinstance(question, str) or not question.strip():
        return jsonify({"error": "Please enter a question."}), 400
    question = question.strip()
    if len(question) > 2000:
        return jsonify({"error": "Questions must be 2,000 characters or fewer."}), 400

    supplied_history = payload.get("history", [])
    if not isinstance(supplied_history, list):
        return jsonify({"error": "Conversation history must be a list."}), 400

    history = []
    for entry in supplied_history:
        if (
            not isinstance(entry, dict)
            or not isinstance(entry.get("question"), str)
            or not isinstance(entry.get("answer"), str)
        ):
            return jsonify({"error": "Each history item needs a question and answer."}), 400
        history.append(
            {"question": entry["question"], "answer": entry["answer"]}
        )

    retriever, chain = get_chatbot()
    answer, sources = answer_question(question, retriever, chain, history)
    return jsonify({"answer": answer, "sources": sources})


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.environ.get("PORT", "5051")), debug=False)
