import express, { type ErrorRequestHandler } from "express";
import { auth } from "./routes/auth";
import { account } from "./routes/account";
import { health } from "./routes/health";
import { artists, search } from "./routes/search";
import { rae } from "./routes/rae";
import { jobs, mixtapes } from "./routes/mixtapes";
import { taste } from "./routes/taste";
import { profile } from "./routes/profile";
import { uploads } from "./routes/uploads";

export const app = express();

app.use(express.json());
app.use("/auth", auth);
app.use("/account", account);
app.use("/health", health);
app.use("/search", search);
app.use("/artists", artists);
app.use("/taste", taste);
app.use("/rae", rae);
app.use("/mixtapes", mixtapes);
app.use("/jobs", jobs);
app.use("/profile", profile);
app.use("/uploads", uploads);

const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: "Something went wrong on our side." });
};

app.use(onError);