from pathlib import Path

from langchain_community.document_loaders import PyPDFLoader
from langchain_community.vectorstores import FAISS
from langchain_core.documents import Document
from langchain_core.output_parsers import StrOutputParser
from langchain_core.prompts import ChatPromptTemplate
from langchain_ollama import ChatOllama, OllamaEmbeddings
from langchain_text_splitters import RecursiveCharacterTextSplitter

BASE_DIR = Path(__file__).resolve().parent
MANUAL_PATH = BASE_DIR / "2-ton-blue-star-d-series-split-ac.pdf"

PROMPT = ChatPromptTemplate.from_template(
    """You are a helpful assistant for the Blue Star IA324VNU and IB324VNU
2-ton split air conditioners.

Answer using the AC manual context and the conversation history. Use the
history to understand follow-up questions and recall earlier answers. Prefer
the manual when it provides the answer. Do not invent product features or
instructions: if the manual and history do not contain enough information,
say so clearly.

Conversation history:
{history}

Manual context:
{context}

User question: {question}
"""
)


def load_manual() -> list[Document]:
    if not MANUAL_PATH.is_file():
        raise FileNotFoundError(f"AC manual not found: {MANUAL_PATH}")

    documents = PyPDFLoader(str(MANUAL_PATH)).load()
    documents = [document for document in documents if document.page_content.strip()]
    if not documents:
        raise ValueError(f"No readable text was found in the AC manual: {MANUAL_PATH}")
    return documents


def build_retriever():
    splitter = RecursiveCharacterTextSplitter(chunk_size=700, chunk_overlap=100)
    chunks = splitter.split_documents(load_manual())
    if not chunks:
        raise ValueError("No searchable text was found in the AC manual.")

    embeddings = OllamaEmbeddings(model="nomic-embed-text")
    database = FAISS.from_documents(chunks, embeddings)
    return database.as_retriever(search_kwargs={"k": 4})


def format_history(chat_history: list[dict[str, str]]) -> str:
    return "\n\n".join(
        f"User: {entry['question']}\nAssistant: {entry['answer']}"
        for entry in chat_history
    ) or "(No previous conversation.)"


def retrieval_query(question: str, chat_history: list[dict[str, str]]) -> str:
    if not chat_history:
        return question

    previous_question = chat_history[-1]["question"]
    previous_answer = chat_history[-1]["answer"]
    return (
        f"Previous question: {previous_question}\n"
        f"Previous answer: {previous_answer}\n"
        f"Follow-up question: {question}"
    )


def answer_question(
    question: str,
    retriever,
    chain,
    chat_history: list[dict[str, str]],
) -> tuple[str, list[str]]:
    documents = retriever.invoke(retrieval_query(question, chat_history))
    context = "\n\n".join(document.page_content for document in documents)
    answer = chain.invoke(
        {
            "context": context or "(No relevant manual text was retrieved.)",
            "history": format_history(chat_history),
            "question": question,
        }
    )
    sources = []
    for document in documents:
        page = document.metadata.get("page")
        source = f"manual page {page + 1}" if isinstance(page, int) else "AC manual"
        if source not in sources:
            sources.append(source)
    return answer, sources


def main() -> None:
    retriever = build_retriever()
    chain = PROMPT | ChatOllama(model="llama3.2", temperature=0) | StrOutputParser()
    chat_history: list[dict[str, str]] = []

    print("Blue Star AC manual chatbot ready. Type 'exit' to stop.")
    while True:
        question = input("You: ").strip()
        if question.lower() in {"exit", "quit", "bye"}:
            print("Bot: Goodbye!")
            break
        if not question:
            continue

        answer, sources = answer_question(question, retriever, chain, chat_history)
        print(f"Bot: {answer}")
        if sources:
            print("Sources:", ", ".join(sources))
        print()
        chat_history.append({"question": question, "answer": answer})


if __name__ == "__main__":
    main()
