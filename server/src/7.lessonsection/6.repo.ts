import { Model, Sequelize, Transaction } from "sequelize";
import { injectable } from "inversify";
import { ILessonSection } from "./0.model";
import { IRepoLessonSection } from "./5.repo.model";
import { DTOLessonSection } from "./7.dto.model";
import { RequestContextProvider } from "../common/service/request-context.service";
import { container } from "../ioc/container";
import {
  getTextbookLesson,
  getTextbookSectionContent,
  getTextbookSections,
} from "../common/service/textbook-content";
import { DTOLesson } from "../7.lesson/7.dto.model";

@injectable()
export class RepoLessonSectionImpl implements IRepoLessonSection {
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

  async isExist(inLessonSectionId: number): Promise<boolean> {
    const LessonSectionModel = this.getModel(DTOLessonSection);
    const found = await LessonSectionModel.findOne({
      where: { Id: inLessonSectionId },
    });
    return found !== null;
  }

  async getAll(
    inSubjectId: number,
    inLessonId: number
  ): Promise<ILessonSection[] | null> {
    const lesson = await this.getLessonAlias(inSubjectId, inLessonId);
    if (lesson?.textbook_id) {
      const textbookLesson = await getTextbookLesson(lesson.textbook_id);
      if (!textbookLesson) {
        throw new Error(
          `Mapped textbook lesson ${lesson.textbook_id} was not found`
        );
      }
      return (await getTextbookSections(textbookLesson, inSubjectId, inLessonId))
        .map((section) => ({ ...section, isGenerated: true }));
    }

    const LessonSectionModel = this.getModel(DTOLessonSection);
    const foundObj = await LessonSectionModel.findAll<DTOLessonSection>({
      where: {
        subject: inSubjectId,
        lesson: inLessonId,
      },
    });
    return foundObj?.map((eachObj) =>
      this.convertToShortObject(eachObj.dataValues)
    );
  }

  async getByLessonId(inLessonId: number): Promise<ILessonSection[] | null> {
    const lesson = await this.getLessonAlias(undefined, inLessonId);
    if (lesson?.textbook_id) {
      const textbookLesson = await getTextbookLesson(lesson.textbook_id);
      if (!textbookLesson) {
        throw new Error(
          `Mapped textbook lesson ${lesson.textbook_id} was not found`
        );
      }
      return (
        await getTextbookSections(
          textbookLesson,
          lesson.subject!,
          inLessonId
        )
      ).map((section) => ({ ...section, isGenerated: true }));
    }

    const LessonSectionModel = this.getModel(DTOLessonSection);
    const foundObj = await LessonSectionModel.findAll<DTOLessonSection>({
      where: {
        lesson: inLessonId,
      },
    });
    return foundObj?.map((eachObj) =>
      this.convertToObject(eachObj.dataValues)
    );
  }

  async getById(inLessonSectionId: number): Promise<ILessonSection | null> {
    const LessonSectionModel = this.getModel(DTOLessonSection);
    const foundObj = await LessonSectionModel.findOne<DTOLessonSection>({
      where: { Id: inLessonSectionId },
    });
    if (foundObj?.dataValues) {
      if (foundObj.dataValues.textbook_id) {
        const content = await getTextbookSectionContent(
          foundObj.dataValues.textbook_id
        );
        return {
          Id: foundObj.dataValues.Id,
          subject: foundObj.dataValues.subject,
          lesson: foundObj.dataValues.lesson,
          ...content,
          isGenerated: true,
        };
      }
      return this.convertToObject(foundObj?.dataValues);
    }
    return null;
  }

  async create(
    inLessonSection: Partial<ILessonSection>,
    transaction?: Transaction
  ): Promise<ILessonSection | null> {
    if (inLessonSection.lesson) {
      const lesson = await this.getLessonAlias(
        inLessonSection.subject,
        inLessonSection.lesson
      );
      if (lesson?.textbook_id) {
        throw new Error(
          "Sections for textbook lessons are managed by the textbook generator"
        );
      }
    }
    const LessonSectionModel = this.getModel(DTOLessonSection);
    const createdObj = await LessonSectionModel.create(inLessonSection, {
      transaction,
    });
    createdObj.dataValues.Id = createdObj.Id;
    return this.convertToObject(createdObj.dataValues);
  }

  async update(
    lessonId: number,
    inLessonSection: ILessonSection,
    transaction?: Transaction
  ): Promise<number> {
    const LessonSectionModel = this.getModel(DTOLessonSection);
    const existing = await LessonSectionModel.findOne<DTOLessonSection>({
      where: { Id: lessonId },
    });
    if (existing?.textbook_id) {
      throw new Error("Generated textbook sections cannot be edited in LearnZy");
    }

    const [count] = await LessonSectionModel.update(inLessonSection, {
      where: { Id: lessonId },
      transaction,
    });

    return count;
  }

  async delete(
    inLessonSectionId: number,
    transaction?: Transaction
  ): Promise<number> {
    const LessonSectionModel = this.getModel(DTOLessonSection);
    const existing = await LessonSectionModel.findOne<DTOLessonSection>({
      where: { Id: inLessonSectionId },
    });
    if (existing?.textbook_id) {
      throw new Error(
        "Generated textbook sections cannot be deleted in LearnZy"
      );
    }
    const count = await LessonSectionModel.destroy({
      where: { Id: inLessonSectionId },
      transaction,
    });
    return count;
  }

  convertToObject(srcObject: DTOLessonSection): ILessonSection {
    return {
      Id: srcObject.Id,
      name: srcObject.name,
      explanation: srcObject.explanation,
      quiz: srcObject.quiz,
      fillblanks: srcObject.fillblanks,
      truefalse: srcObject.truefalse,
      shortquestion: srcObject.shortquestion,
      subject: srcObject.subject,
      lesson: srcObject.lesson,
      isGenerated: Boolean(srcObject.textbook_id),
    };
  }

  convertToShortObject(srcObject: DTOLessonSection): ILessonSection {
    return {
      Id: srcObject.Id,
      name: srcObject.name,
      explanation: srcObject.explanation?.slice(0, 1000),
      quiz: srcObject.quiz?.slice(0, 1000),
      fillblanks: srcObject.fillblanks?.slice(0, 1000),
      truefalse: srcObject.truefalse?.slice(0, 1000),
      shortquestion: srcObject.shortquestion?.slice(0, 1000),
      subject: srcObject.subject,
      lesson: srcObject.lesson,
      isGenerated: Boolean(srcObject.textbook_id),
    };
  }

  private async getLessonAlias(
    subjectId: number | undefined,
    lessonId: number
  ): Promise<DTOLesson | null> {
    const LessonModel = this.getModel(DTOLesson);
    return LessonModel.findOne<DTOLesson>({
      where: {
        Id: lessonId,
        ...(subjectId === undefined ? {} : { subject: subjectId }),
      },
    });
  }
}
