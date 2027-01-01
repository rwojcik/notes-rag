import json
import torch
from transformers import AutoModel, AutoTokenizer
name = "BAAI/bge-m3"
tokenizer = AutoTokenizer.from_pretrained(name)
model = AutoModel.from_pretrained(name).eval()
tests = ["Kopia zapasowa bazy danych wykonywana jest co noc.", "Bread dough needs yeast and flour.", "Zażółć gęślą\njaźń.\n", "End of sequence"]
with torch.no_grad():
    batch = tokenizer(tests, padding=True, return_tensors="pt")
    vectors = torch.nn.functional.normalize(model(**batch).last_hidden_state[:, 0], dim=1)
    with open("scripts/bge/reference.json","w") as f:
        json.dump([dict(text=t, vector=v, tokens=ids[:int(mask.sum())].tolist()) for t,v,ids,mask in zip(tests,vectors.tolist(),batch.input_ids,batch.attention_mask)], f)
