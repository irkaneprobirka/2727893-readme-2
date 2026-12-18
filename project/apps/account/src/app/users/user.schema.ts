import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ collection: 'users', versionKey: false })
export class UserRecord {
  @Prop({ default: true, select: false }) registrationPending!: boolean;
  @Prop({ type: String, required: true }) _id!: string;
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email!: string;
  @Prop({ required: true, minlength: 3, maxlength: 50 }) name!: string;
  @Prop({ required: true, select: false }) passwordHash!: string;
  @Prop() avatarId?: string;
  @Prop({ type: Date, required: true, default: Date.now }) createdAt!: Date;
}

export const UserSchema = SchemaFactory.createForClass(UserRecord);
