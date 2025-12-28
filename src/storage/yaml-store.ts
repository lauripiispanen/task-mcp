import { parse, stringify } from "yaml";
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync, readdirSync } from "fs";
import { join, dirname } from "path";

export class YamlStore {
  private basePath: string;

  constructor(basePath: string) {
    this.basePath = basePath;
  }

  private ensureDir(filePath: string): void {
    const dir = dirname(filePath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
  }

  getPath(filename: string): string {
    return join(this.basePath, filename);
  }

  exists(filename: string): boolean {
    return existsSync(this.getPath(filename));
  }

  dirExists(): boolean {
    return existsSync(this.basePath);
  }

  read<T>(filename: string): T | null {
    const filePath = this.getPath(filename);
    if (!existsSync(filePath)) {
      return null;
    }
    const content = readFileSync(filePath, "utf-8");
    return parse(content) as T;
  }

  write<T>(filename: string, data: T): void {
    const filePath = this.getPath(filename);
    this.ensureDir(filePath);
    const content = stringify(data, {
      lineWidth: 0, // Don't wrap long lines
      defaultStringType: "PLAIN",
      defaultKeyType: "PLAIN",
    });
    writeFileSync(filePath, content, "utf-8");
  }

  delete(filename: string): boolean {
    const filePath = this.getPath(filename);
    if (!existsSync(filePath)) {
      return false;
    }
    unlinkSync(filePath);
    return true;
  }

  list(pattern?: RegExp): string[] {
    if (!existsSync(this.basePath)) {
      return [];
    }
    const files = readdirSync(this.basePath);
    if (pattern) {
      return files.filter((f) => pattern.test(f));
    }
    return files;
  }
}
