import dotenv from "dotenv";

dotenv.config();

const { createApp } = await import("./app.js");
const port = Number(process.env.PORT) || 3001;
const app = createApp();

app.listen(port, () => {
    console.log(`TheBurgerHotdog API listening on port ${port}`);
});
