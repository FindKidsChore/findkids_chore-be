from fastapi import FastAPI

app = FastAPI(title="FindKids Chore AI Analytics")

@app.get("/")
def read_root():
    return {"message": "FastAPI AI Service is running!"}
