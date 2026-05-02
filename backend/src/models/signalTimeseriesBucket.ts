import mongoose, { Schema } from "mongoose";

/** Unix minute bucket: Math.floor(ms / 60_000). */
export interface SignalTimeseriesBucketDoc {
  componentId: string;
  bucketMinute: number;
  count: number;
}

const signalTimeseriesBucketSchema = new Schema<SignalTimeseriesBucketDoc>(
  {
    componentId: { type: String, required: true },
    bucketMinute: { type: Number, required: true },
    count: { type: Number, required: true, default: 0 },
  },
  { collection: "signal_timeseries_buckets" },
);

signalTimeseriesBucketSchema.index({ componentId: 1, bucketMinute: 1 }, { unique: true });

export const SignalTimeseriesBucketModel =
  mongoose.models.SignalTimeseriesBucket ??
  mongoose.model<SignalTimeseriesBucketDoc>("SignalTimeseriesBucket", signalTimeseriesBucketSchema);
