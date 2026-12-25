import { Model, Sequelize, Transaction } from "sequelize";
import { injectable } from "inversify";
import { ILesson } from "./0.model";
import { IRepoLesson } from "./5.repo.model";
import { DTOLesson } from "./7.dto.model";
import { RequestContextProvider } from "../common/service/request-context.service";
import { container } from "../ioc/container";
import {
  findTextbookTopicsForSubject,
  getTextbookLesson,
  getTextbookLessons,
  upsertTextbookLessonAlias,
} from "../common/service/textbook-content";

@injectable()
export class RepoLessonImpl implements IRepoLesson {
  private getModel<T extends typeof Model>(model: T): T {
    const contextProvider = container.get(RequestContextProvider);
    const context = contextProvider.get();

    if (!context || !context.databaseConnection) {
      throw new Error("Sequelize instance not found in context");
    }

    const modelInstance = context.databaseConnection.model(model.name) as T;
    if (!modelInstance) {
      throw new Error(`Model ${model.name} not initialized`);
    }

    return modelInstance;
  }

  async isExist(inLessonId: number): Promise<boolean> {
    const LessonModel = this.getModel(DTOLesson);
    const found = await LessonModel.findOne({
      where: { Id: inLessonId },
    });
    return found !== null;
  }

  async getAll(inSubjectId: number): Promise<ILesson[] | null> {
    const topics = await findTextbookTopicsForSubject(inSubjectId);
    if (topics.length > 0) {
      const lessons: ILesson[] = [];
      for (const topic of topics) {
        const textbookLessons = await getTextbookLessons(topic.topic);
        for (const textbookLesson of textbookLessons) {
          const alias = await upsertTextbookLessonAlias(
            inSubjectId,
            textbookLesson
          );
          lessons.push({
            Id: alias.Id,
            name: alias.name,
            subject: alias.subject,
            isGenerated: true,
          });
        }
      }
      return lessons;
    }

    const LessonModel = this.getModel(DTOLesson);
    const foundObj = await LessonModel.findAll<DTOLesson>({
      where: { subject: inSubjectId },
    });
    return foundObj?.map((eachObj) => this.convertToObject(eachObj.dataValues));
  }

  async getById(inLessonId: number): Promise<ILesson | null> {
    const LessonModel = this.getModel(DTOLesson);
    const foundObj = await LessonModel.findOne<DTOLesson>({
      where: { Id: inLessonId },
    });
    if (foundObj?.dataValues) {
      const lesson = this.convertToObject(foundObj.dataValues);
      if (foundObj.dataValues.textbook_id) {
        const textbookLesson = await getTextbookLesson(
          foundObj.dataValues.textbook_id
        );
        if (!textbookLesson) {
          throw new Error(
            `Mapped textbook lesson ${foundObj.dataValues.textbook_id} was not found`
          );
        }
        lesson.name = textbookLesson.name;
        lesson.isGenerated = true;
      }
      return lesson;
    }
    return null;
  }

  async create(
    inLesson: Partial<ILesson>,
    transaction?: Transaction
  ): Promise<ILesson | null> {
    if (
      inLesson.subject &&
      (await findTextbookTopicsForSubject(inLesson.subject)).length > 0
    ) {
      throw new Error("Lessons for this subject are managed by the textbook generator");
    }
    const LessonModel = this.getModel(DTOLesson);
    const createdObj = await LessonModel.create(inLesson, {
      transaction,
    });
    createdObj.dataValues.Id = createdObj.Id;
    return this.convertToObject(createdObj.dataValues);
  }

  async update(
    lessonId: number,
    inLesson: ILesson,
    transaction?: Transaction
  ): Promise<number> {
    const LessonModel = this.getModel(DTOLesson);
    const existing = await LessonModel.findOne<DTOLesson>({
      where: { Id: lessonId },
    });
    if (existing?.textbook_id) {
      throw new Error("Generated textbook lessons cannot be edited in LearnZy");
    }

    const [count] = await LessonModel.update(inLesson, {
      where: { Id: lessonId },
      transaction,
    });

    return count;
  }

  async delete(inLessonId: number, transaction?: Transaction): Promise<number> {
    const LessonModel = this.getModel(DTOLesson);
    const existing = await LessonModel.findOne<DTOLesson>({
      where: { Id: inLessonId },
    });
    if (existing?.textbook_id) {
      throw new Error("Generated textbook lessons cannot be deleted in LearnZy");
    }
    const count = await LessonModel.destroy({
      where: { Id: inLessonId },
      transaction,
    });
    return count;
  }

  convertToObject(srcObject: DTOLesson): ILesson {
    return {
      Id: srcObject.Id,
      name: srcObject.name,
      subject: srcObject.subject,
      isGenerated: Boolean(srcObject.textbook_id),
    };
  }
}
