import mongoose, { Schema } from "mongoose";

export interface SignalDoc {
  componentId: string;
  payload: Record<string, unknown>;
  incidentId: string;
  timestamp: Date;
}

const signalSchema = new Schema<SignalDoc>(
  {
    componentId: { type: String, required: true, index: true },
    payload: { type: Schema.Types.Mixed, required: true },
    incidentId: { type: String, required: true, index: true },
    timestamp: { type: Date, required: true, index: true },
  },
  { collection: "signals" },
);

export const SignalModel =
  mongoose.models.Signal ?? mongoose.model<SignalDoc>("Signal", signalSchema);
