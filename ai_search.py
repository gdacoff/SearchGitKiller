from flask import Flask, request, jsonify
from sentence_transformers import SentenceTransformer

app = Flask(__name__)

print("Загрузка модели эмбеддингов...")
model = SentenceTransformer('paraphrase-multilingual-MiniLM-L12-v2')
print("✅ Векторизатор готов! Сервер слушает порт 8001...")

@app.route('/vectorize', methods=['POST'])
def vectorize():
    data = request.json
    if not data or 'text' not in data:
        return jsonify({'error': 'Пустой текст'}), 400

    vector = model.encode(data['text']).tolist()
    return jsonify({'embedding': vector})

if __name__ == '__main__':
    # Глушим системные логи Flask, чтобы не засорять терминал
    import logging
    log = logging.getLogger('werkzeug')
    log.setLevel(logging.ERROR)

    app.run(host='127.0.0.1', port=8001)