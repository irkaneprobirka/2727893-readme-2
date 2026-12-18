import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ collection: 'subscribers', versionKey: false })
export class Subscriber {
  @Prop({ type: String }) _id!: string;
  @Prop({ required: true }) email!: string;
  @Prop({ required: true }) name!: string;
}
@Schema({ collection: 'publications', versionKey: false })
export class Publication {
  @Prop({ type: String }) _id!: string;
  @Prop() title!: string;
  @Prop() url!: string;
  @Prop({ enum: ['published', 'draft', 'deleted'] }) status!: string;
  @Prop({ required: true }) version!: number;
}
@Schema({ collection: 'deliveries', versionKey: false })
export class Delivery {
  @Prop({ type: String }) _id!: string;
  @Prop({ index: true }) userId!: string;
  @Prop() postId!: string;
  @Prop({ type: Date }) sentAt!: Date;
}
@Schema({ collection: 'locks', versionKey: false })
export class DigestLock {
  @Prop({ type: String }) _id!: string;
  @Prop() owner!: string;
  @Prop({ type: Date }) until!: Date;
}
export const notificationModels = [
  Subscriber,
  Publication,
  Delivery,
  DigestLock,
].map((model) => ({
  name: model.name,
  schema: SchemaFactory.createForClass<object>(model),
}));
